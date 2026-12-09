// Team summaries (Phase 9.5): two sentences on why a team works and one on its weak point, made from the
// score parts the engine already computed. Cached by a hash of those parts, so a summary is only remade
// when the team's score changes.
import { type Db, t } from '@gp/db';
import type { TeamScore } from '@gp/engine';
import { and, eq } from 'drizzle-orm';
import type { AiProvider } from './types';

export const SUMMARY_SYSTEM = `You explain Zenless Zone Zero team scores to the player who owns the team.
Write exactly three sentences, plain text: two on why the team works, one on its weak point.
Use only the score parts you are given; do not add numbers that are not in them, and do not mention "points" unless quoting a part.`;

export const hashOf = (v: unknown) =>
	new Bun.CryptoHasher('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 32);

export interface Summary {
	text: string;
	model: string | null;
	cached: boolean;
}

/** The cached summary for a team when its score parts are unchanged, else null. */
export function cachedSummary(db: Db, team: TeamScore): Summary | null {
	const key = [...team.ids].sort().join('+');
	const row = db
		.select()
		.from(t.aiCache)
		.where(and(eq(t.aiCache.kind, 'summary'), eq(t.aiCache.key, key)))
		.get();
	return row && row.hash === hashOf(team.parts)
		? { text: String((row.data as { text: string }).text), model: row.model, cached: true }
		: null;
}

/** A summary for one team, from the cache or the model. `names` maps ids to names for the prompt. */
export async function teamSummary(
	db: Db,
	provider: AiProvider,
	team: TeamScore,
	names: (id: string) => string,
): Promise<Summary> {
	const hit = cachedSummary(db, team);
	if (hit) return hit;
	const prompt = [
		`Team (lead first): ${team.ids.map(names).join(', ')}`,
		`Total score: ${team.total}`,
		'Score parts:',
		...team.parts.map((p) => `- ${p.pts > 0 ? '+' : ''}${p.pts} ${p.label} (${p.kind})`),
		...(team.clashes.length ? ['Clashes:', ...team.clashes.map((c) => `- ${c.why}`)] : []),
		...(team.lead ? [`Lead: ${team.lead.why}`] : []),
	].join('\n');
	const res = await provider.chat({
		system: SUMMARY_SYSTEM,
		messages: [{ role: 'user', content: prompt }],
		maxTokens: 300,
	});
	const text = res.text.trim();
	const key = [...team.ids].sort().join('+');
	const row = {
		kind: 'summary',
		key,
		hash: hashOf(team.parts),
		data: { text },
		model: res.model,
		createdAt: new Date().toISOString(),
	};
	db.insert(t.aiCache)
		.values(row)
		.onConflictDoUpdate({ target: [t.aiCache.kind, t.aiCache.key], set: row })
		.run();
	return { text, model: res.model, cached: false };
}
