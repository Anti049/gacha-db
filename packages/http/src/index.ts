// One fetch wrapper for every source: per-host rate limits, a clear user agent, ETag caching,
// timeouts and retries with backoff. Sources never call fetch() directly.

/** Honest user agent so site owners can see who is calling and how to reach the project. Override with GP_USER_AGENT. */
export const USER_AGENT =
	process.env.GP_USER_AGENT ?? 'GachaPlanner/1.0 (self-hosted; +https://github.com/Anti049/gacha-db)';

const lastHit = new Map<string, number>();
/**
 * Test and seeding hook: when set, requests go to this function instead of the network and the polite gaps
 * and retry back-off are skipped (they exist for real hosts). Set with useFetch(), cleared with useFetch(null).
 */
let stub: ((url: string, init: RequestInit) => Promise<Response>) | null = null;
export function useFetch(fn: typeof stub) {
	stub = fn;
}
const call = (url: string, init: RequestInit) => (stub ? stub(url, init) : fetch(url, init));
const sleep = (ms: number) => (stub ? Promise.resolve() : Bun.sleep(ms));
const etags = new Map<string, { etag: string; body: string }>();
// Requests to one host run one after another, so the gap below holds even when callers run in parallel.
const queues = new Map<string, Promise<unknown>>();

export interface GetOptions {
	/** Minimum time between two requests to the same host (default 1.5 s). */
	minGapMs?: number;
	headers?: Record<string, string>;
	method?: 'GET' | 'POST';
	/** JSON body for POST requests. */
	body?: unknown;
	/** Per-request timeout (default 20 s). */
	timeoutMs?: number;
}

export class HttpError extends Error {
	constructor(
		public url: string,
		public status: number,
	) {
		super(`HTTP ${status} for ${url}`);
	}
}

/** Runs `fn` after every earlier request to the same host has finished. */
function onHost<T>(host: string, fn: () => Promise<T>): Promise<T> {
	const prev = queues.get(host) ?? Promise.resolve();
	const next = prev.catch(() => undefined).then(fn);
	queues.set(host, next);
	return next;
}

export function getText(url: string, o: GetOptions = {}): Promise<string> {
	const host = new URL(url).host;
	return onHost(host, async () => {
		const gap = o.minGapMs ?? 1500;
		for (let attempt = 0; attempt < 4; attempt++) {
			// Wait so we never hit one host more often than minGapMs.
			const wait = (lastHit.get(host) ?? 0) + gap - Date.now();
			if (wait > 0) await sleep(wait);
			lastHit.set(host, Date.now());
			// ETags only make sense for GETs; a POST body changes what the response means.
			const cached = o.method === 'POST' ? undefined : etags.get(url);
			let res: Response;
			try {
				res = await call(url, {
					method: o.method ?? 'GET',
					headers: {
						'user-agent': USER_AGENT,
						...(cached ? { 'if-none-match': cached.etag } : {}),
						...(o.body ? { 'content-type': 'application/json' } : {}),
						...o.headers,
					},
					...(o.body ? { body: JSON.stringify(o.body) } : {}),
					signal: AbortSignal.timeout(o.timeoutMs ?? 20_000),
				});
			} catch {
				// Network error or timeout: back off and retry like a 5xx.
				await sleep(2 ** attempt * 2000);
				continue;
			}
			if (res.status === 304 && cached) return cached.body;
			if (res.ok) {
				const body = await res.text();
				const etag = res.headers.get('etag');
				if (etag && o.method !== 'POST') etags.set(url, { etag, body });
				return body;
			}
			// 4xx other than 429 will not fix itself: fail now so source health shows it.
			if (res.status !== 429 && res.status < 500) throw new HttpError(url, res.status);
			await sleep(2 ** attempt * 2000);
		}
		throw new HttpError(url, 0);
	});
}

export const getJson = async <T>(url: string, o?: GetOptions): Promise<T> =>
	JSON.parse(await getText(url, o)) as T;

/** Test helper: forget rate-limit timestamps and cached ETags. */
export function resetHttpState() {
	lastHit.clear();
	etags.clear();
	queues.clear();
}

/** Binary download (icons, banner art) with the same per-host gap, user agent and retries as getText. */
export function getBytes(
	url: string,
	o: Pick<GetOptions, 'minGapMs' | 'timeoutMs'> = {},
): Promise<Uint8Array> {
	const host = new URL(url).host;
	return onHost(host, async () => {
		const gap = o.minGapMs ?? 500;
		for (let attempt = 0; attempt < 3; attempt++) {
			const wait = (lastHit.get(host) ?? 0) + gap - Date.now();
			if (wait > 0) await sleep(wait);
			lastHit.set(host, Date.now());
			try {
				const res = await call(url, {
					headers: { 'user-agent': USER_AGENT },
					signal: AbortSignal.timeout(o.timeoutMs ?? 30_000),
				});
				if (res.ok) return new Uint8Array(await res.arrayBuffer());
				if (res.status !== 429 && res.status < 500) throw new HttpError(url, res.status);
			} catch (e) {
				if (e instanceof HttpError) throw e;
			}
			await sleep(2 ** attempt * 2000);
		}
		throw new HttpError(url, 0);
	});
}
