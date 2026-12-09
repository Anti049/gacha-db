// Phase 9 jobs: rule extraction ("rules") and patch impact ("patch"). Both do nothing while AI is off.
// Extraction is idempotent: each agent's kit text is hashed, and an agent is only sent to the model when
// its kit changed since the last extraction, so the job can run on every kit event and daily without
// repeating work or cost.
import {
	AiDisabled,
	type AiProvider,
	EXTRACTION_SYSTEM,
	extractionPrompt,
	hashOf,
	type KitAgent,
	kitText,
	parseExtraction,
	patchImpact,
	providerFor,
	UNREADABLE,
} from '@gp/ai';
import { type Db, t } from '@gp/db';
import { parseAA } from '@gp/engine';
import { and, desc, eq } from 'drizzle-orm';
import { log } from './log';
import { emit } from './store';

/** At most this many agents per run (a first run over the whole roster spreads across a few days). */
export const RULES_PER_RUN = 20;
/** Room for one agent's reply (each proposal carries an exact quote from the kit). */
export const EXTRACTION_MAX_TOKENS = 4000;

export async function rulesJob(
	db: Db,
	params: Record<string, string> = {},
	provider: AiProvider = providerFor(db, 'small'),
) {
	if (provider.id === 'off') return { skipped: 'AI assist is off' };
	const game = params.game ?? 'zzz';
	const only = params.ids ? new Set(params.ids.split(',')) : null;
	const agents: KitAgent[] = db
		.select()
		.from(t.characters)
		.where(eq(t.characters.game, game))
		.all()
		.map((c) => ({
			id: c.id,
			name: c.name,
			role: c.role,
			attribute: c.attribute,
			faction: c.faction,
			kit: c.kit ?? null,
		}));
	const overrides = new Set(
		db
			.select({ id: t.aaOverrides.characterId })
			.from(t.aaOverrides)
			.where(eq(t.aaOverrides.game, game))
			.all()
			.map((o) => o.id),
	);
	const done: { id: string; proposed: number; dropped: string[] }[] = [];
	for (const agent of agents) {
		if (done.length >= RULES_PER_RUN) break;
		if (only && !only.has(agent.id)) continue;
		const text = kitText(agent.kit);
		if (!text) continue;
		const key = `${game}:${agent.id}`;
		const hash = hashOf(text);
		const prev = db
			.select()
			.from(t.aiCache)
			.where(and(eq(t.aiCache.kind, 'rules'), eq(t.aiCache.key, key)))
			.get();
		if (prev?.hash === hash && !params.force) continue;

		// Ask for the AA condition only when the pattern parser cannot read it and no one wrote one by hand.
		const wantAA = parseAA(agent.kit?.additionalAbility).unparsed === true && !overrides.has(agent.id);
		let reply: string;
		let cutOff = false;
		try {
			// Every proposal quotes the kit word for word, so long kits need room: 1,200 tokens cut some off.
			const res = await provider.chat({
				system: EXTRACTION_SYSTEM,
				messages: [{ role: 'user', content: extractionPrompt(agent, agents, wantAA) }],
				maxTokens: EXTRACTION_MAX_TOKENS,
			});
			reply = res.text;
			cutOff = res.cutOff === true;
		} catch (e) {
			if (e instanceof AiDisabled) return { skipped: e.message };
			throw e; // budget or network: the job fails and the next run continues where this one stopped
		}
		const { proposals, dropped } = cutOff
			? { proposals: [], dropped: ['reply was cut off at the token limit'] }
			: parseExtraction(reply, agent, agents);
		// An unreadable reply is not "done": log its start to see why, and leave the agent for the next run.
		if (dropped.some((d) => UNREADABLE.includes(d))) {
			log({ msg: 'ai reply unreadable', agent: agent.name, dropped, start: reply.slice(0, 300) });
			done.push({ id: agent.id, proposed: 0, dropped });
			continue;
		}
		const charRow = db
			.select({ provenance: t.characters.provenance })
			.from(t.characters)
			.where(and(eq(t.characters.game, game), eq(t.characters.id, agent.id)))
			.get();
		let added = 0;
		for (const p of proposals) {
			// Never propose a rule that exists in any status: an approved one is done, a rejected one stays rejected.
			const exists = db
				.select({ id: t.rules.id })
				.from(t.rules)
				.where(and(eq(t.rules.game, game), eq(t.rules.kind, p.kind), eq(t.rules.a, p.a), eq(t.rules.b, p.b)))
				.get();
			if (exists) continue;
			db.insert(t.rules)
				.values({
					game,
					kind: p.kind,
					a: p.a,
					b: p.b,
					points: p.points,
					why: p.why,
					status: 'proposed',
					origin: 'ai',
					quote: p.quote,
					provenance: {
						source: `ai:${provider.model}`,
						fetchedAt: new Date().toISOString(),
						confidence: 'estimate',
						...(charRow?.provenance?.url ? { url: charRow.provenance.url } : {}),
					},
				})
				.run();
			added++;
		}
		const row = {
			kind: 'rules',
			key,
			hash,
			data: { proposed: added, dropped },
			model: provider.model,
			createdAt: new Date().toISOString(),
		};
		db.insert(t.aiCache)
			.values(row)
			.onConflictDoUpdate({ target: [t.aiCache.kind, t.aiCache.key], set: row })
			.run();
		if (added) emit(db, 'rule.proposed', { game, characterId: agent.id, name: agent.name, count: added });
		if (dropped.length) log({ msg: 'ai proposals dropped', agent: agent.name, dropped });
		done.push({ id: agent.id, proposed: added, dropped });
	}
	return { agents: done.length, proposed: done.reduce((n, d) => n + d.proposed, 0) };
}

/** Patch impact for every profile after a version update (params.version, else the latest version). */
export async function patchJob(
	db: Db,
	params: Record<string, string> = {},
	provider: AiProvider = providerFor(db, 'small'),
) {
	if (provider.id === 'off') return { skipped: 'AI assist is off' };
	const game = params.game ?? 'zzz';
	const version =
		params.version ??
		db.select().from(t.versions).where(eq(t.versions.game, game)).orderBy(desc(t.versions.updateAt)).get()
			?.version;
	if (!version) return { skipped: 'no version yet' };
	const out: number[] = [];
	for (const p of db.select({ id: t.profiles.id }).from(t.profiles).all()) {
		await patchImpact(db, provider, p.id, version, game);
		out.push(p.id);
	}
	return { version, profiles: out.length };
}
