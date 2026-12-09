// The polite client against a local server: user agent, ETag reuse, per-host gap and error handling.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { getJson, getText, HttpError, resetHttpState, USER_AGENT } from '../src/index';

let hits = 0;
let lastUa = '';
const server = Bun.serve({
	port: 0,
	fetch(req) {
		hits++;
		lastUa = req.headers.get('user-agent') ?? '';
		const path = new URL(req.url).pathname;
		if (path === '/etag') {
			if (req.headers.get('if-none-match') === '"v1"') return new Response(null, { status: 304 });
			return new Response('{"v":1}', { headers: { etag: '"v1"' } });
		}
		if (path === '/missing') return new Response('no', { status: 404 });
		return new Response('ok');
	},
});
const base = `http://localhost:${server.port}`;
afterAll(() => server.stop());
beforeEach(() => {
	resetHttpState();
	hits = 0;
});

test('sends the project user agent', async () => {
	await getText(`${base}/plain`, { minGapMs: 0 });
	expect(lastUa).toBe(USER_AGENT);
});

test('reuses the cached body on 304', async () => {
	expect(await getJson<{ v: number }>(`${base}/etag`, { minGapMs: 0 })).toEqual({ v: 1 });
	expect(await getJson<{ v: number }>(`${base}/etag`, { minGapMs: 0 })).toEqual({ v: 1 });
	expect(hits).toBe(2);
});

test('waits minGapMs between requests to one host', async () => {
	const start = Date.now();
	await Promise.all([getText(`${base}/a`, { minGapMs: 150 }), getText(`${base}/b`, { minGapMs: 150 })]);
	expect(Date.now() - start).toBeGreaterThanOrEqual(140);
});

test('a 404 fails at once with HttpError', async () => {
	await expect(getText(`${base}/missing`, { minGapMs: 0 })).rejects.toBeInstanceOf(HttpError);
	expect(hits).toBe(1);
});

// The test hook: requests go to the stand-in, gaps and back-off are skipped, 5xx is retried, 4xx is not.
import { getBytes, useFetch } from '../src/index';

test('useFetch routes requests to a stand-in and retries 5xx without waiting', async () => {
	let calls = 0;
	useFetch(async (url) => {
		calls++;
		if (url.endsWith('/flaky') && calls < 3) return new Response('busy', { status: 503 });
		if (url.endsWith('/gone')) return new Response('no', { status: 410 });
		if (url.endsWith('/bin')) return new Response(new Uint8Array([1, 2, 3]));
		return new Response('fine');
	});
	try {
		const start = Date.now();
		expect(await getText('https://example.test/flaky', { minGapMs: 5000 })).toBe('fine');
		expect(calls).toBe(3);
		expect(Date.now() - start).toBeLessThan(1000);
		await expect(getText('https://example.test/gone')).rejects.toBeInstanceOf(HttpError);
		expect([...(await getBytes('https://example.test/bin'))]).toEqual([1, 2, 3]);
		await expect(getBytes('https://example.test/gone')).rejects.toBeInstanceOf(HttpError);
	} finally {
		useFetch(null);
	}
});

test('a network error is retried and then reported as status 0', async () => {
	useFetch(async () => {
		throw new TypeError('connection refused');
	});
	try {
		await expect(getText('https://example.test/down')).rejects.toMatchObject({ status: 0 });
	} finally {
		useFetch(null);
	}
});
