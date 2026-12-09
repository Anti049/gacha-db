// The native app's own logic (12B.11): capabilities only for listed https servers, start-up decisions, pairing
// QR codes limited to the listed servers, and the offline search.
import { describe, expect, test } from 'bun:test';
import type { Snapshot } from '@gp/core';
import { capabilities, serverHosts } from '../scripts/gen-capability';
import { pairTarget } from '../src/lib/pair';
import { searchCopy } from '../src/lib/search';
import { compareVersions, decide, type Handshake } from '../src/lib/start';

describe('gen-capability', () => {
	test('accepts only https addresses without a path', () => {
		expect(serverHosts('https://gacha-db.moe, https://gp.example.com/').hosts).toEqual([
			'gacha-db.moe',
			'gp.example.com',
		]);
		expect(() => serverHosts('http://gacha-db.moe')).toThrow();
		expect(() => serverHosts('https://gacha-db.moe/app')).toThrow();
		expect(() => serverHosts('https://gacha-db.moe/?x=1')).toThrow();
		expect(() => serverHosts('')).toThrow();
	});
	test('the server capability lists exactly the hosts and their subdomains', () => {
		const c = capabilities(['gacha-db.moe']);
		const desktop = c['server-desktop.json'] as { remote: { urls: string[] } };
		expect(desktop.remote.urls).toEqual(['https://gacha-db.moe/*', 'https://*.gacha-db.moe/*']);
		expect(JSON.stringify(c)).not.toContain('http://');
	});
});

describe('start-up', () => {
	const h: Handshake = {
		app: 'gacha-planner',
		serverVersion: '0.1.0',
		serverTime: '',
		snapshotSchema: 1,
		minAppVersion: '0.1.0',
		latestAppVersion: '0.1.0',
	};
	const copies = (n: number) => async () => (n ? [{ game: 'zzz' as const, builtAt: '2026-12-08' }] : []);
	test('no server saved → first run', async () => {
		expect(await decide(null, async () => h, copies(1))).toEqual({ kind: 'connect' });
	});
	test('reachable → live', async () => {
		expect((await decide('https://gacha-db.moe', async () => h, copies(1))).kind).toBe('live');
	});
	test('unreachable with a copy → offline; without one → no copy', async () => {
		const down = async () => {
			throw new Error('timeout');
		};
		expect(await decide('https://gacha-db.moe', down, copies(1))).toEqual({ kind: 'offline', game: 'zzz' });
		expect(await decide('https://gacha-db.moe', down, copies(0))).toEqual({ kind: 'no-copy' });
	});
	test('versions compare numerically', () => {
		expect(compareVersions('0.10.0', '0.9.9')).toBeGreaterThan(0);
		expect(compareVersions('v1.0.0', '1.0')).toBe(0);
	});
});

test('pairing QR codes must point at a listed server', () => {
	const servers = ['https://gacha-db.moe'];
	expect(pairTarget('https://gacha-db.moe/pair?code=abc', servers)?.host).toBe('gacha-db.moe');
	expect(pairTarget('https://zzz.gacha-db.moe/pair?code=abc', servers)).toBeTruthy();
	expect(pairTarget('https://evil.example/pair?code=abc', servers)).toBeNull();
	expect(pairTarget('https://gacha-db.moe.evil.example/pair?code=abc', servers)).toBeNull();
	expect(pairTarget('http://gacha-db.moe/pair?code=abc', servers)).toBeNull();
	expect(pairTarget('https://gacha-db.moe/settings', servers)).toBeNull();
	expect(pairTarget('not a url', servers)).toBeNull();
});

test('offline search finds names first, then kit text', () => {
	const s = {
		characters: [
			{
				id: '1',
				name: 'Ellen',
				attribute: 'Ice',
				role: 'Attack',
				kit: { additionalAbility: 'Frost when an Ice agent' },
			},
			{ id: '2', name: 'Miyabi', attribute: 'Ice', role: 'Anomaly', kit: {} },
		],
		weapons: [{ id: '9', name: 'Deep Sea Visitor', effect: 'Ice DMG' }],
		catalog: {},
	} as unknown as Snapshot;
	const hits = searchCopy(s, 'ellen');
	expect(hits[0]?.href).toBe('agent/1');
	expect(searchCopy(s, 'frost').map((x) => x.id)).toEqual(['1']);
	expect(searchCopy(s, '')).toEqual([]);
});
