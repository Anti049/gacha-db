// Phase 9 in the worker: the rules job proposes validated rules once per kit (re-runs cost nothing), does
// nothing while AI is off, and admin alerts reach only admins' profiles.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FakeProvider, OFF } from '@gp/ai';
import { openDb, t } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import { rulesJob } from '../src/ai';
import { route } from '../src/alerts/notifier';

const prov = {
	source: 'hoyowiki',
	fetchedAt: '2026-12-08T00:00:00Z',
	confidence: 'official' as const,
	url: 'https://wiki.hoyolab.com/x',
};
const fixture = (f: string) =>
	readFileSync(join(import.meta.dir, '../../../packages/ai/test/fixtures', f), 'utf8');

function seeded() {
	const db = openDb(':memory:');
	migrateDb(db);
	const velina = JSON.parse(fixture('kit-velina.json'));
	db.insert(t.characters)
		.values({
			game: 'zzz',
			id: velina.id,
			name: velina.name,
			rarity: 'S',
			role: velina.role,
			attribute: velina.attribute,
			faction: velina.faction,
			released: false,
			kit: velina.kit,
			provenance: prov,
		})
		.run();
	db.insert(t.characters)
		.values({
			game: 'zzz',
			id: '1311',
			name: 'Kafka',
			rarity: 'S',
			role: 'Anomaly',
			attribute: 'Electric',
			released: true,
			provenance: prov,
		})
		.run();
	return db;
}

describe('rules job', () => {
	test('proposes validated rules once; an unchanged kit is not sent again', async () => {
		const db = seeded();
		const first = await rulesJob(db, {}, new FakeProvider([{ text: fixture('reply-good.txt') }]));
		expect(first).toEqual({ agents: 1, proposed: 3 });
		// Only the AI's rows (migrations seed a few guide rules too).
		const rules = db
			.select()
			.from(t.rules)
			.all()
			.filter((r) => r.origin === 'ai');
		expect(rules.map((r) => [r.kind, r.status, r.origin])).toEqual([
			['aa', 'proposed', 'ai'],
			['tag', 'proposed', 'ai'],
			['synergy', 'proposed', 'ai'],
		]);
		expect(rules[2]?.provenance.url).toBe(prov.url);
		expect(
			db
				.select()
				.from(t.domainEvents)
				.all()
				.map((e) => e.type),
		).toContain('rule.proposed');
		// No recorded replies left: a second call to the model would throw.
		expect(await rulesJob(db, {}, new FakeProvider([]))).toEqual({ agents: 0, proposed: 0 });
	});

	test('a rejected proposal is never proposed again', async () => {
		const db = seeded();
		await rulesJob(db, {}, new FakeProvider([{ text: fixture('reply-good.txt') }]));
		db.update(t.rules).set({ status: 'rejected' }).run();
		await rulesJob(db, { force: '1' }, new FakeProvider([{ text: fixture('reply-good.txt') }]));
		const ai = db
			.select()
			.from(t.rules)
			.all()
			.filter((r) => r.origin === 'ai');
		expect(ai).toHaveLength(3);
		expect(ai.every((r) => r.status === 'rejected')).toBe(true);
	});

	test('an unreadable or cut-off reply is not recorded as done: the next run asks again', async () => {
		const db = seeded();
		const good = fixture('reply-good.txt');
		expect(await rulesJob(db, {}, new FakeProvider([{ text: 'Sure! Here are some thoughts…' }]))).toEqual({
			agents: 1,
			proposed: 0,
		});
		expect(
			await rulesJob(db, {}, new FakeProvider([{ text: good.slice(0, good.length / 2), cutOff: true }])),
		).toEqual({ agents: 1, proposed: 0 });
		expect(await rulesJob(db, {}, new FakeProvider([{ text: good }]))).toEqual({ agents: 1, proposed: 3 });
	});

	test('asks for enough room for quoted proposals', async () => {
		const fake = new FakeProvider([{ text: fixture('reply-good.txt') }]);
		await rulesJob(seeded(), {}, fake);
		expect(fake.seen[0]?.maxTokens).toBeGreaterThanOrEqual(4000);
	});

	test('does nothing while AI is off', async () => {
		expect(await rulesJob(seeded(), {}, OFF)).toEqual({ skipped: 'AI assist is off' });
	});
});

describe('admin alerts', () => {
	test('source.failed goes only to profiles owned by admins', () => {
		const db = seeded();
		const admin = db
			.insert(t.users)
			.values({ name: 'a', passwordHash: 'x', role: 'admin', createdAt: 'now' })
			.returning({ id: t.users.id })
			.get();
		const member = db
			.insert(t.users)
			.values({ name: 'm', passwordHash: 'x', role: 'member', createdAt: 'now' })
			.returning({ id: t.users.id })
			.get();
		const pa = db
			.insert(t.profiles)
			.values({ name: 'A', settings: {}, ownerUserId: admin.id })
			.returning({ id: t.profiles.id })
			.get();
		db.insert(t.profiles).values({ name: 'M', settings: {}, ownerUserId: member.id }).run();
		const routed = route(db, {
			id: 1,
			type: 'source.failed',
			payload: { source: 'hoyowiki', error: '503' },
			createdAt: '2026-12-08T00:00:00Z',
		});
		expect(routed.map((r) => [r.profileId, r.alert.type])).toEqual([[pa.id, 'admin.source.failed']]);
	});
});
