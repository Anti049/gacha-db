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
