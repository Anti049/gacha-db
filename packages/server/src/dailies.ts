// The planner's side of the gacha-dailies contract (Phase 9B): a typed client for the orchestrator's API
// (docs/dailies-api.md) and the webhook signature check. Shared by the worker (poll, webhook, guard) and
// the web app (the admin Automation page). The browser never talks to gacha-dailies directly.
import { createHmac, timingSafeEqual } from 'node:crypto';

export type DailiesGame = 'zzz' | 'genshin' | 'hsr' | 'wuwa';
export const DAILIES_GAMES: { id: DailiesGame; name: string; tool: string }[] = [
	{ id: 'zzz', name: 'Zenless Zone Zero', tool: 'ZenlessZoneZero-OneDragon' },
	{ id: 'genshin', name: 'Genshin Impact', tool: 'BetterGI' },
	{ id: 'hsr', name: 'Honkai: Star Rail', tool: 'March7thAssistant' },
	{ id: 'wuwa', name: 'Wuthering Waves', tool: 'ok-ww' },
];

export type VmState = 'running' | 'stopped' | 'starting' | 'stopping' | 'unknown';

export interface DailiesStatus {
	vm: VmState;
	backend: 'libvirt' | 'truenas';
	current: { id: string; game: string | null; step: string | null; startedAt: string } | null;
	nextRun: string | null;
	pausedUntil: string | null;
}

export interface DailiesGameResult {
	game: string;
	result: 'ok' | 'failed' | 'skipped' | 'running';
	durationS: number | null;
	error: string | null;
	screenshots: string[];
}

export interface DailiesRun {
	id: string;
	startedAt: string;
	finishedAt: string | null;
	result: 'running' | 'ok' | 'partial' | 'failed' | 'stopped';
	trigger: string;
	error: string | null;
	games: DailiesGameResult[];
}

export interface DailiesGameConfig {
	enabled: boolean;
	tasks: Record<string, boolean>;
	timeoutMin: number;
}

export interface DailiesConfig {
	/** Daily start time, HH:MM in the orchestrator's time zone. */
	runAt: string;
	retries: number;
	games: Record<string, DailiesGameConfig>;
}

export class DailiesError extends Error {
	constructor(
		readonly status: number,
		message: string,
	) {
		super(message);
		this.name = 'DailiesError';
	}
}

/** Off unless DAILIES_URL and DAILIES_TOKEN are both set. */
export const dailiesConfigured = (env = process.env) => Boolean(env.DAILIES_URL && env.DAILIES_TOKEN);

export class DailiesClient {
	constructor(
		private base = process.env.DAILIES_URL ?? '',
		private token = process.env.DAILIES_TOKEN ?? '',
		private fetcher: typeof fetch = fetch,
	) {}

	private async call<T>(method: string, path: string, body?: unknown, raw = false): Promise<T> {
		if (!this.base || !this.token)
			throw new DailiesError(503, 'gacha-dailies is not configured (DAILIES_URL, DAILIES_TOKEN)');
		let res: Response;
		try {
			res = await this.fetcher(`${this.base.replace(/\/$/, '')}${path}`, {
				method,
				headers: {
					authorization: `Bearer ${this.token}`,
					...(body === undefined ? {} : { 'content-type': 'application/json' }),
				},
				...(body === undefined ? {} : { body: JSON.stringify(body) }),
				signal: AbortSignal.timeout(20_000),
			});
		} catch (e) {
			throw new DailiesError(502, `gacha-dailies unreachable: ${e instanceof Error ? e.message : e}`);
		}
		if (!res.ok) {
			const detail = ((await res.json().catch(() => ({}))) as { detail?: string; error?: string }).detail;
			throw new DailiesError(res.status, detail ?? `gacha-dailies answered ${res.status}`);
		}
		return (
			raw ? new Uint8Array(await res.arrayBuffer()) : res.status === 204 ? undefined : await res.json()
		) as T;
	}

	status = () => this.call<DailiesStatus>('GET', '/status');
	runs = (limit = 20) => this.call<DailiesRun[]>('GET', `/runs?limit=${limit}`);
	/** Starts a run; `games` empty = every enabled game. `tasks` adds one-off tasks such as { update: true }. */
	startRun = (opts: { games?: string[]; tasks?: Record<string, boolean>; trigger?: string } = {}) =>
		this.call<{ id: string }>('POST', '/runs', opts);
	stopRun = () => this.call<void>('POST', '/runs/current/stop');
	vm = (action: 'start' | 'stop' | 'force-stop') => this.call<{ vm: VmState }>('POST', `/vm/${action}`);
	config = () => this.call<DailiesConfig>('GET', '/config');
	saveConfig = (c: DailiesConfig) => this.call<DailiesConfig>('PUT', '/config', c);
	pause = (until: string) => this.call<{ pausedUntil: string }>('POST', '/pause', { until });
	resume = () => this.call<void>('DELETE', '/pause');
	/** A failure screenshot (PNG). Names come from run results; anything else is refused here first. */
	screenshot = (runId: string, name: string) => {
		if (!/^[\w.-]{1,80}$/.test(runId) || !/^[\w.-]{1,120}\.png$/.test(name))
			throw new DailiesError(400, 'Bad screenshot name');
		return this.call<Uint8Array>(
			'GET',
			`/runs/${encodeURIComponent(runId)}/screenshots/${encodeURIComponent(name)}`,
			undefined,
			true,
		);
	};
	/** 9B.7: what a tool spends stamina on (the orchestrator maps it into the tool's own config). */
	setTarget = (tool: string, target: FarmTarget) =>
		this.call<void>('PUT', `/tools/${encodeURIComponent(tool)}/target`, target);
}

export interface FarmTarget {
	game: string;
	/** The material to farm and the activity that drops it, from the farming plan. */
	material: string;
	activity: string;
	/** Runs the plan wants (the tool may cap it by stamina). */
	runs: number;
}

// ── Webhooks (9B.4) ──

export type DailiesEventType =
	| 'run.started'
	| 'game.finished'
	| 'game.failed'
	| 'run.finished'
	| 'vm.state'
	| 'inventory.captured';
export interface DailiesWebhook {
	type: DailiesEventType;
	/** ISO time the orchestrator created the event; bodies older than 5 minutes are refused (replays). */
	at: string;
	runId?: string;
	game?: string;
	result?: string;
	durationS?: number;
	error?: string;
	screenshots?: string[];
	vm?: VmState;
	trigger?: string;
}

export const WEBHOOK_MAX_AGE_MS = 5 * 60_000;

/** hex HMAC-SHA256 of the raw body, as the orchestrator sends it in X-Signature ("sha256=<hex>"). */
export const signBody = (secret: string, body: string) =>
	`sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

/**
 * Checks a webhook: signature over the exact raw body (constant-time), then its age. Returns the parsed
 * event or a reason it was refused.
 */
export function verifyWebhook(
	secret: string,
	rawBody: string,
	signature: string | null,
	now = Date.now(),
): { ok: true; event: DailiesWebhook } | { ok: false; reason: string } {
	if (!secret) return { ok: false, reason: 'DAILIES_WEBHOOK_SECRET is not set' };
	const want = Buffer.from(signBody(secret, rawBody));
	const got = Buffer.from(signature ?? '');
	if (want.length !== got.length || !timingSafeEqual(want, got))
		return { ok: false, reason: 'bad signature' };
	let event: DailiesWebhook;
	try {
		event = JSON.parse(rawBody) as DailiesWebhook;
	} catch {
		return { ok: false, reason: 'not JSON' };
	}
	const at = Date.parse(event.at);
	if (!Number.isFinite(at) || Math.abs(now - at) > WEBHOOK_MAX_AGE_MS)
		return { ok: false, reason: 'too old' };
	return { ok: true, event };
}

/** The Automation page's switches (stored in app_settings 'dailies.prefs'), all honoured by the worker. */
export interface DailiesPrefs {
	/** 9B.7: set each tool's stamina target from the farming plan. */
	targets: boolean;
	/** 9B.6: pause over maintenance, then update and run. */
	guard: boolean;
	/** 9B.8: ask runs the planner starts to capture inventory screenshots. */
	inventory: boolean;
}
export const DEFAULT_DAILIES_PREFS: DailiesPrefs = { targets: true, guard: true, inventory: false };
