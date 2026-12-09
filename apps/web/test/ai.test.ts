// Phase 9 review queue in the web app: approving a tag or AA proposal writes it where the engine reads it
// and asks for a score refresh; rejecting changes nothing else; Undo reverts the latest decision; members
// get 403; with the provider Off the panels' guard reports a reason. Temporary DATA_DIR.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'gp-ai-'));
process.env.DATA_DIR = dir;
const { getDb, t } = await import('@gp/db');
const { migrateDb } = await import('@gp/db/migrate');
const { writeAiConfig } = await import('@gp/ai');
const ai = await import('../src/lib/server/ai.ts');

const ADMIN = { id: 1, name: 'nico', role: 'admin' as const };
const MEMBER = { id: 2, name: 'guest', role: 'member' as const };
const prov = { source: 'ai:fake', fetchedAt: 'now', confidence: 'estimate' as const };

beforeAll(() => migrateDb(getDb()));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const propose = (kind: string, a: string, b: string, points = 0) =>
	getDb()
		.insert(t.rules)
		.values({
			game: 'zzz',
			kind,
			a,
			b,
			points,
			why: 'test',
			status: 'proposed',
			origin: 'ai',
			quote: 'q',
			provenance: prov,
		})
		.returning({ id: t.rules.id })
		.get().id;
const events = () =>
	getDb()
		.select()
		.from(t.domainEvents)
		.all()
		.map((e) => e.type);

describe('rule review', () => {
	test('approving a tag writes character_tags and asks for a refresh; Undo removes it', () => {
		const id = propose('tag', '1561', 'needs:test-tag');
		const aiTags = () =>
			getDb()
				.select()
				.from(t.characterTags)
				.all()
				.filter((r) => r.origin === 'ai')
				.map((r) => r.tag);
		expect(ai.reviewQueue('zzz').map((p) => p.id)).toContain(id);
		expect(ai.decide(ADMIN, id, 'approved')).toBe(true);
		expect(aiTags()).toEqual(['needs:test-tag']);
		expect(events()).toContain('rule.approved');
		expect(ai.lastDecision('zzz')?.id).toBe(id);
		ai.undoLast(ADMIN, 'zzz');
		expect(aiTags()).toEqual([]);
		expect(ai.reviewQueue('zzz').map((p) => p.id)).toContain(id);
	});

	test('approving an AA proposal writes the override; an edited pair keeps its new points', () => {
		const aa = propose('aa', '1561', '{"roles":["Anomaly"]}');
		ai.decide(ADMIN, aa, 'approved');
		expect(getDb().select().from(t.aaOverrides).get()?.condition).toEqual({ roles: ['Anomaly'] });
		const pair = propose('synergy', '1561', '1311', 15);
		ai.decide(ADMIN, pair, 'approved', { points: -8, why: 'Fight over the same buildup' });
		const r = getDb()
			.select()
			.from(t.rules)
			.all()
			.find((x) => x.id === pair);
		expect([r?.kind, r?.points, r?.why]).toEqual(['anti', -8, 'Fight over the same buildup']);
	});

	test('rejecting changes nothing the engine reads, and a decided proposal cannot be decided again', () => {
		const before = events().length;
		const id = propose('tag', '1311', 'gives:shock');
		expect(ai.decide(ADMIN, id, 'rejected')).toBe(true);
		expect(events().length).toBe(before);
		expect(
			getDb()
				.select()
				.from(t.characterTags)
				.all()
				.some((r) => r.tag === 'gives:shock'),
		).toBe(false);
		expect(ai.decide(ADMIN, id, 'approved')).toBe(false);
	});

	test('members get 403', () => {
		const id = propose('tag', '1311', 'needs:stun');
		for (const fn of [
			() => ai.decide(MEMBER, id, 'approved'),
			() => ai.undoLast(MEMBER, 'zzz'),
			() => ai.decide(null, id, 'rejected'),
		]) {
			try {
				fn();
				throw new Error('should have thrown');
			} catch (e) {
				expect((e as { status?: number }).status).toBe(403);
			}
		}
	});
});

describe('AI off', () => {
	test('every AI panel hides: the guard gives a reason until a provider is configured', () => {
		writeAiConfig(getDb(), { provider: 'off' });
		expect(ai.aiOffReason()).toBe('AI assist is off');
		writeAiConfig(getDb(), { provider: 'ollama', ollamaUrl: 'http://ollama:11434' });
		expect(ai.aiOffReason()).toBeNull();
		writeAiConfig(getDb(), { provider: 'off' });
	});
});
