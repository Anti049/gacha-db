// Phase 8 in the web app: sign-in helpers, the safe ?next= redirect, the manual-entry schemas and form
// parser, CSV import parsing, admin-only checks (403) and image uploads. Uses a temporary DATA_DIR, so the
// real database is never touched.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseForm, validateManual } from '@gp/core';

// Before anything opens the database: point DATA_DIR at a scratch folder.
const dir = mkdtempSync(join(tmpdir(), 'gp-admin-'));
process.env.DATA_DIR = dir;
const { getDb, t } = await import('@gp/db');
const { migrateDb } = await import('@gp/db/migrate');
const auth = await import('../src/lib/server/auth.ts');
const admin = await import('../src/lib/server/admin.ts');
const uploads = await import('../src/lib/server/uploads.ts');
const { setRootDomain } = await import('../src/lib/hosts-core.ts');

beforeAll(() => migrateDb(getDb()));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const ADMIN = { id: 1, name: 'nico', role: 'admin' as const };
const MEMBER = { id: 2, name: 'guest', role: 'member' as const };

describe('sign-in', () => {
	test('passwords verify, wrong ones and unknown names do not', async () => {
		await auth.createUser('nico', 'correct horse battery', 'admin');
		expect(await auth.checkPassword('nico', 'correct horse battery')).toMatchObject({
			name: 'nico',
			role: 'admin',
		});
		expect(await auth.checkPassword('nico', 'wrong password!')).toBeNull();
		expect(await auth.checkPassword('nobody', 'correct horse battery')).toBeNull();
		await expect(auth.createUser('short', 'tooshort', 'member')).rejects.toThrow(/10 characters/);
	});

	test('sessions store only a hash of the token and end on sign-out', () => {
		const user = getDb().select().from(t.users).get();
		if (!user) throw new Error('no user');
		const { token } = auth.createSession(user.id);
		expect(
			getDb()
				.select()
				.from(t.sessions)
				.all()
				.some((s) => s.idHash === token),
		).toBe(false);
		expect(auth.validateSession(token)?.user.name).toBe('nico');
		auth.endSession(token);
		expect(auth.validateSession(token)).toBeNull();
		expect(auth.validateSession('made-up')).toBeNull();
	});

	test('five failures from one address block further tries', () => {
		const ip = '203.0.113.9';
		for (let i = 0; i < auth.LOGIN_LIMIT; i++) auth.loginFailed(ip);
		expect(auth.loginBlocked(ip)).toBe(true);
		expect(auth.loginBlocked('203.0.113.10')).toBe(false);
	});

	test('?next= only goes to this site or its game hosts', () => {
		expect(auth.safeNext('/zzz/team')).toBe('/zzz/team');
		expect(auth.safeNext('//evil.example')).toBe('/');
		expect(auth.safeNext('/\\evil.example')).toBe('/');
		expect(auth.safeNext('https://evil.example/zzz')).toBe('/');
		setRootDomain('gacha-db.moe');
		expect(auth.safeNext('https://zzz.gacha-db.moe/team')).toBe('https://zzz.gacha-db.moe/team');
		expect(auth.safeNext('https://gacha-db.moe.evil.example/')).toBe('/');
		setRootDomain('');
	});
});

describe('manual entry schemas', () => {
	test('a new agent needs every required field; an edit may set one', () => {
		expect(validateManual('characters', { id: 'velina', name: 'Velina' }, false).success).toBe(false);
		expect(
			validateManual(
				'characters',
				{ id: 'velina', name: 'Velina', rarity: 'S', role: 'Anomaly', attribute: 'Ether', released: false },
				false,
			).success,
		).toBe(true);
		expect(validateManual('characters', { faction: 'Spook Shack' }, true).success).toBe(true);
		expect(validateManual('characters', { role: 'Tank' }, true).success).toBe(false);
	});

	test('banners need ISO dates and a version like 2.5', () => {
		const base = {
			id: '2.5:X',
			channelName: 'X',
			kind: 'character',
			featuredIds: ['1'],
			startAt: null,
			endAt: '2027-01-12T19:59:00Z',
			version: '2.5',
		};
		expect(validateManual('banners', base, false).success).toBe(true);
		expect(validateManual('banners', { ...base, endAt: 'next tuesday' }, false).success).toBe(false);
		expect(validateManual('banners', { ...base, version: 'v2' }, false).success).toBe(false);
	});

	test('the form parser types values and leaves blanks out', () => {
		expect(
			parseForm('banners', {
				id: '2.5:X',
				featuredIds: '1301, 1311',
				endAt: '2027-01-12T19:59',
				isRerun: 'no',
				startAt: '',
			}),
		).toEqual({
			id: '2.5:X',
			featuredIds: ['1301', '1311'],
			endAt: '2027-01-12T19:59:00Z',
			isRerun: false,
		});
		expect(parseForm('events', { id: 'e', premiumCurrency: '420' }).premiumCurrency).toEqual({
			amount: 420,
			confidence: 'user',
		});
	});

	test('CSV with quotes, doubled quotes and CRLF', () => {
		expect(admin.parseCsv('id,name,featuredIds\r\n1,"Ye, Shunguang","a,b"\r\n2,"Say ""hi""",c\r\n')).toEqual([
			{ id: '1', name: 'Ye, Shunguang', featuredIds: 'a,b' },
			{ id: '2', name: 'Say "hi"', featuredIds: 'c' },
		]);
	});

	test('a banner cannot feature an agent the database does not know', () => {
		const { errors } = admin.checkEntry('zzz', 'banners', {
			id: '2.5:X',
			channelName: 'X',
			kind: 'character',
			featuredIds: ['999'],
			startAt: null,
			endAt: '2027-01-12T19:59:00Z',
			version: '2.5',
		});
		expect(errors.some((e) => e.includes('"999"'))).toBe(true);
	});
});

describe('admin only', () => {
	test('members and signed-out visitors get 403 from every admin write', async () => {
		const status = async (p: Promise<unknown>) =>
			p.then(() => 200).catch((e: { status?: number }) => e.status);
		for (const who of [MEMBER, null]) {
			expect(() => admin.requireAdmin(who)).toThrow();
			expect(await status(admin.saveEntry(who, 'zzz', 'characters', { id: 'x' }, 'override', null))).toBe(
				403,
			);
			expect(await status(admin.clearEntry(who, 1))).toBe(403);
			expect(await status(admin.importRecords(who, 'zzz', 'characters', '[]', 'fallback', true))).toBe(403);
		}
		expect(() => admin.requireAdmin(ADMIN)).not.toThrow();
	});

	test('a dry-run import reports each row and saves nothing', async () => {
		const csv =
			'id,name,rarity,role,attribute,released\nvelina,Velina,S,Anomaly,Ether,no\nbad,Bad,X,Attack,Fire,yes\n';
		const res = await admin.importRecords(ADMIN, 'zzz', 'characters', csv, 'fallback', true);
		expect(res.rows.map((r) => [r.entityId, r.action, r.errors.length > 0])).toEqual([
			['velina', 'add', false],
			['bad', 'add', true],
		]);
		expect(res.saved).toBe(0);
		expect(getDb().select().from(t.manualEntries).all()).toHaveLength(0);
	});
});

describe('uploads', () => {
	const sharp = async () => (await import('sharp')).default;

	test('magic bytes decide the type, not the file name', () => {
		expect(uploads.sniff(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('png');
		expect(uploads.sniff(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
		expect(uploads.sniff(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('webp');
		expect(uploads.sniff(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
		expect(uploads.sniff(new TextEncoder().encode('GIF89a'))).toBeNull();
	});

	test('a PNG is re-encoded to WebP, stored by hash and read back', async () => {
		const png = await (await sharp())({
			create: { width: 2000, height: 1000, channels: 3, background: '#d4f34a' },
		})
			.png()
			.toBuffer();
		const res = await uploads.storeUpload(new File([png], 'icon.png', { type: 'image/png' }), 1);
		expect(res.hash).toMatch(/^[a-f0-9]{64}$/);
		expect([res.width, res.height]).toEqual([1024, 512]);
		const back = await uploads.readUpload(res.hash);
		expect(back && uploads.sniff(back)).toBe('webp');
		expect(await uploads.readUpload('../planner.sqlite')).toBeNull();
	});

	test('a file named .png that is not an image, or is too big, is refused', async () => {
		await expect(uploads.storeUpload(new File(['<script>alert(1)</script>'], 'x.png'), 1)).rejects.toThrow(
			/PNG, JPEG and WebP/,
		);
		await expect(
			uploads.storeUpload(new File([new Uint8Array(uploads.MAX_UPLOAD + 1)], 'big.png'), 1),
		).rejects.toThrow(/5 MB/);
		// Right magic bytes, broken body: sharp cannot decode it.
		await expect(
			uploads.storeUpload(
				new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])], 'x.png'),
				1,
			),
		).rejects.toThrow(/could not be read/);
	});
});
