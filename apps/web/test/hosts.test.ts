// Per-game subdomains (6.12): host → game, link building with and without a root domain, the three redirects.
import { afterEach, describe, expect, test } from 'bun:test';
import { gameFromHost, gameUrl, rootUrl, setRootDomain } from '../src/lib/hosts-core.ts';
import { properUrl } from '../src/lib/redirects.ts';

afterEach(() => setRootDomain(''));

describe('without a root domain', () => {
	test('path URLs and no game hosts', () => {
		expect(gameFromHost('zzz.example.com')).toBeNull();
		expect(gameUrl('zzz', '/team')).toBe('/zzz/team');
		expect(gameUrl('zzz')).toBe('/zzz');
		expect(rootUrl('/settings')).toBe('/settings');
		expect(properUrl(new URL('http://localhost:5173/zzz/team'))).toBeNull();
	});
});

describe('with gacha-db.moe', () => {
	test('hosts map to games; unknown subdomains do not', () => {
		setRootDomain('gacha-db.moe');
		expect(gameFromHost('zzz.gacha-db.moe')).toBe('zzz');
		expect(gameFromHost('gi.gacha-db.moe')).toBe('genshin');
		expect(gameFromHost('ae.gacha-db.moe')).toBe('endfield');
		expect(gameFromHost('www.gacha-db.moe')).toBeNull();
		expect(gameFromHost('gacha-db.moe')).toBeNull();
		expect(gameUrl('hsr', '/team')).toBe('https://hsr.gacha-db.moe/team');
		expect(rootUrl('/accounts')).toBe('https://gacha-db.moe/accounts');
	});
	test('the three redirects', () => {
		setRootDomain('gacha-db.moe');
		expect(properUrl(new URL('https://gi.gacha-db.moe/zzz/team?pool=owned'))).toBe(
			'https://zzz.gacha-db.moe/team?pool=owned',
		);
		expect(properUrl(new URL('https://zzz.gacha-db.moe/settings'))).toBe('https://gacha-db.moe/settings');
		expect(properUrl(new URL('https://gacha-db.moe/zzz/team'))).toBe('https://zzz.gacha-db.moe/team');
		expect(properUrl(new URL('https://zzz.gacha-db.moe/team'))).toBeNull();
		expect(properUrl(new URL('https://zzz.gacha-db.moe/api/ical/x'))).toBeNull();
	});
});

test('localhost keeps the port and uses http', () => {
	setRootDomain('localhost:5173');
	expect(gameFromHost('zzz.localhost:5173')).toBe('zzz');
	expect(gameUrl('zzz', '/team')).toBe('http://zzz.localhost:5173/team');
});
