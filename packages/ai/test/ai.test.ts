// Phase 9 with recorded model replies (fixtures), never live calls: extraction validation (a quote not in
// the kit is discarded), the Claude and Ollama tool loops, the budget, Off, the tools reading the same
// cache as the pages, the rules job's idempotency and summary caching.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openDb, t } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import type { TeamScore } from '@gp/engine';
import { sql } from 'drizzle-orm';
import {
	AiBudgetExceeded,
	aiUnavailable,
	ClaudeProvider,
	DEFAULT_AI,
	FakeProvider,
	jsonFromReply,
	type KitAgent,
	MeteredProvider,
	OllamaProvider,
	parseExtraction,
	providerFor,
	quoteInKit,
	rosterTools,
	teamSummary,
	writeAiConfig,
} from '../src';

const fx = (f: string) => readFileSync(join(import.meta.dir, 'fixtures', f), 'utf8');
const velina = JSON.parse(fx('kit-velina.json')) as KitAgent;
const kafka: KitAgent = { id: '1311', name: 'Kafka', role: 'Anomaly', attribute: 'Electric', kit: null };
const all = [velina, kafka];

function fresh() {
	const db = openDb(':memory:');
	migrateDb(db);
	return db;
}

describe('rule extraction', () => {
	test('a good reply becomes an AA condition, a tag and a clamped pair', () => {
		const { proposals, dropped } = parseExtraction(fx('reply-good.txt'), velina, all);
		expect(dropped).toEqual([]);
		expect(proposals.map((p) => [p.kind, p.b, p.points])).toEqual([
			['aa', '{"roles":["Anomaly"]}', 0],
			['tag', 'needs:disorder', 0],
			['synergy', '1311', 20], // 35 clamped to +20
		]);
	});

	test('a pair whose quote is not in the kit text is discarded', () => {
		const { proposals, dropped } = parseExtraction(fx('reply-bad-quote.txt'), velina, all);
		expect(proposals).toEqual([]);
		expect(dropped).toEqual(['pair with Kafka: quote not in the kit']);
	});

	test('one bad item is dropped alone; an over-long reason is shortened, not rejected', () => {
		const good = jsonFromReply(fx('reply-good.txt')) as { tags: Record<string, unknown>[] };
		const longWhy = `${'Disorder triggers keep her Energy topped up during long fights. '.repeat(6)}`;
		const reply = JSON.stringify({
			...good,
			tags: [
				{ tag: 'Not A Tag', why: 'bad format', quote: 'x'.repeat(10) },
				{ ...good.tags[0], why: longWhy },
			],
		});
		const { proposals, dropped } = parseExtraction(reply, velina, all);
		expect(dropped).toEqual([
			'tag 1: tag Invalid string: must match pattern /^(needs|gives|role):[a-z][a-z-]*$/',
		]);
		const tag = proposals.find((p) => p.kind === 'tag');
		expect(tag?.why.length).toBeLessThanOrEqual(200);
		expect(tag?.why.endsWith('…')).toBe(true);
		expect(proposals.map((p) => p.kind)).toEqual(['aa', 'tag', 'synergy']);
	});

	test('prose instead of JSON proposes nothing', () => {
		expect(parseExtraction(fx('reply-not-json.txt'), velina, all)).toEqual({
			proposals: [],
			dropped: ['reply was not JSON'],
		});
	});

	test('an unknown agent is dropped; quotes match across re-wrapped whitespace', () => {
		const reply = JSON.stringify({
			pairs: [{ with: 'Nobody', points: 5, why: 'n/a here', quote: 'Velina restores 10 Energy.' }],
		});
		expect(parseExtraction(reply, velina, all).dropped).toEqual(['pair with Nobody: unknown agent']);
		expect(
			quoteInKit(
				'Velina   restores\n10 Energy',
				'When an enemy suffers Disorder, Velina restores 10 Energy.',
			),
		).toBe(true);
	});
});

describe('providers', () => {
	test('Claude: runs the tool the model asks for and sends back a tool_result', async () => {
		const turns = JSON.parse(fx('claude-tool-turns.json'));
		const sent: unknown[] = [];
		const client = {
			messages: {
				// Record what was sent (a copy: the provider keeps appending to the same array), then replay.
				create: async (body: unknown) => {
					sent.push(structuredClone(body));
					return turns.shift();
				},
			},
		};
		const p = new ClaudeProvider('claude-sonnet-5-5', { client });
		const res = await p.chat({
			system: 's',
			messages: [{ role: 'user', content: 'Best for Deadly Assault?' }],
			tools: [
				{
					name: 'endgame_picks',
					description: 'd',
					input: { type: 'object' },
					run: async () => ({ total: 412 }),
				},
			],
		});
		expect(res.text).toBe('Your best Deadly Assault set totals 412 [endgame_picks].');
		expect(res.toolCalls).toEqual([
			{ name: 'endgame_picks', args: { mode: 'deadly-assault' }, result: { total: 412 } },
		]);
		expect(res.usage).toEqual({ input: 2100, output: 70 });
		const second = sent[1] as { messages: { role: string; content: unknown }[] };
		expect(second.messages.at(-1)).toEqual({
			role: 'user',
			content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: '{"total":412}' }],
		});
	});

	test('Ollama: the same loop over /api/chat', async () => {
		const replies = [
			{
				message: {
					role: 'assistant',
					content: '',
					tool_calls: [{ function: { name: 'odds', arguments: '{"pulls":90}' } }],
				},
				prompt_eval_count: 50,
				eval_count: 5,
			},
			{ message: { role: 'assistant', content: '93% [odds]' }, prompt_eval_count: 80, eval_count: 6 },
		];
		const fetcher = (async () => new Response(JSON.stringify(replies.shift()))) as unknown as typeof fetch;
		const res = await new OllamaProvider('qwen3:8b', 'http://ollama:11434', fetcher).chat({
			system: 's',
			messages: [{ role: 'user', content: 'odds?' }],
			tools: [{ name: 'odds', description: 'd', input: {}, run: async (a) => ({ got: a }) }],
		});
		expect(res.text).toBe('93% [odds]');
		expect(res.toolCalls[0]?.result).toEqual({ got: { pulls: 90 } });
		expect(res.usage).toEqual({ input: 130, output: 11 });
	});

	test('the budget refuses calls once the month is used up', async () => {
		const db = fresh();
		const p = new MeteredProvider(db, new FakeProvider([{ text: 'a' }, { text: 'b' }]), 200);
		await p.chat({ system: '', messages: [] }); // records 150 tokens
		await p.chat({ system: '', messages: [] }); // 300: over budget after this one
		await expect(p.chat({ system: '', messages: [] })).rejects.toBeInstanceOf(AiBudgetExceeded);
	});

	test('Off: no provider, and the reason every panel uses to hide itself', async () => {
		const db = fresh();
		expect(providerFor(db, 'small').id).toBe('off');
		await expect(providerFor(db, 'small').chat({ system: '', messages: [] })).rejects.toThrow(
			'AI assist is off',
		);
		expect(aiUnavailable(DEFAULT_AI)).toBe('AI assist is off');
		writeAiConfig(db, { provider: 'claude' });
		expect(aiUnavailable({ ...DEFAULT_AI, provider: 'claude' }, {})).toBe('ANTHROPIC_API_KEY is not set');
		expect(aiUnavailable({ ...DEFAULT_AI, provider: 'claude' }, { ANTHROPIC_API_KEY: 'k' })).toBeNull();
	});
});

describe('tools and caches', () => {
	const team: TeamScore = {
		ids: ['1311', '1561', '1191'],
		total: 88,
		raw: 88,
		parts: [{ label: 'Disorder pair', pts: 20, kind: 'synergy' }],
		clashes: [],
		aaActive: [],
		projected: false,
	};

	test('endgame_picks returns exactly what the Endgame page shows (the engine cache)', async () => {
		const db = fresh();
		const p = db
			.insert(t.profiles)
			.values({ name: 'Me', settings: {} })
			.returning({ id: t.profiles.id })
			.get();
		db.insert(t.engineCache)
			.values({
				profileId: p.id,
				kind: 'endgame',
				key: 'deadly-assault',
				data: { teams: [team], total: 88 },
				computedAt: 'now',
			})
			.run();
		const tool = rosterTools(db, p.id).find((x) => x.name === 'endgame_picks');
		expect(await tool?.run({ mode: 'deadly-assault' })).toMatchObject({
			mode: 'deadly-assault',
			total: 88,
			teams: [{ total: 88 }],
		});
	});

	test('search_knowledge reads the full-text index; odd punctuation cannot break the query', async () => {
		const db = fresh();
		const p = db
			.insert(t.profiles)
			.values({ name: 'Me', settings: {} })
			.returning({ id: t.profiles.id })
			.get();
		db.run(
			sql`INSERT INTO search_index (game, kind, ref, title, body, url) VALUES ('zzz', 'lore', 'Ellen Joe/Lore', 'Ellen — lore', 'She always carries a lollipop.', 'agent/1191?tab=lore')`,
		);
		const tool = rosterTools(db, p.id).find((x) => x.name === 'search_knowledge');
		expect(await tool?.run({ query: 'lollipop' })).toEqual([
			{
				kind: 'lore',
				title: 'Ellen — lore',
				excerpt: 'She always carries a [lollipop].',
				link: 'agent/1191?tab=lore',
			},
		]);
		expect(await tool?.run({ query: '(lolli" *' })).toHaveLength(1);
		expect(await tool?.run({ query: '!!' })).toEqual([]);
	});

	test('get_activity and get_item read the knowledge tables and point at in-app pages', async () => {
		const db = fresh();
		const p = db
			.insert(t.profiles)
			.values({ name: 'Me', settings: {} })
			.returning({ id: t.profiles.id })
			.get();
		db.insert(t.activities)
			.values({
				game: 'zzz',
				id: 'hollow-zero',
				name: 'Hollow Zero',
				kind: 'Permanent',
				reset: 'Weekly progress resets every Monday.',
				facts: ['The largest Hollow.'],
				url: 'https://zenless-zone-zero.fandom.com/wiki/Hollow_Zero',
			})
			.run();
		db.insert(t.catalog)
			.values({
				game: 'zzz',
				kind: 'material',
				id: 'm1',
				name: 'Dennies',
				rarity: null,
				data: {},
				provenance: { source: 'hoyowiki', fetchedAt: 'now', confidence: 'official' },
			} as never)
			.run();
		const tools = rosterTools(db, p.id);
		expect(await tools.find((x) => x.name === 'get_activity')?.run({ name: 'hollow zero' })).toMatchObject({
			name: 'Hollow Zero',
			page: 'activities?id=hollow-zero',
			source: 'ZZZ wiki: Hollow Zero',
		});
		expect(await tools.find((x) => x.name === 'get_item')?.run({ name: 'denn' })).toMatchObject({
			kind: 'material',
			name: 'Dennies',
			page: 'database/materials/m1',
		});
	});

	test('a team summary is cached until the score parts change', async () => {
		const db = fresh();
		const fake = new FakeProvider([{ text: 'First.' }, { text: 'Second.' }]);
		expect((await teamSummary(db, fake, team, (id) => id)).text).toBe('First.');
		expect((await teamSummary(db, fake, team, (id) => id)).cached).toBe(true);
		const changed = { ...team, parts: [...team.parts, { label: 'Meta', pts: 5, kind: 'meta' as const }] };
		expect((await teamSummary(db, fake, changed, (id) => id)).text).toBe('Second.');
	});
});

test('jsonFromReply finds the object in bare, fenced, chatty and <think> replies', async () => {
	const { jsonFromReply } = await import('../src/extract');
	const o = { tags: [], pairs: [], aaCondition: null };
	const j = JSON.stringify(o);
	for (const reply of [
		j,
		`\`\`\`json\n${j}\n\`\`\``,
		`Here you go:\n${j}\nHope that helps.`,
		`<think>maybe {x}</think>${j}`,
	])
		expect(jsonFromReply(reply)).toEqual(o);
	// A fence holding something else (a quoted snippet) doesn't hide the JSON after it.
	expect(jsonFromReply(`\`\`\`\nquote\n\`\`\`\n${j}`)).toEqual(o);
	expect(() => jsonFromReply('no json here')).toThrow();
});
