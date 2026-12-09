// Team summary (Phase 9.5): POST { ids, game? } → three sentences on the team, cached until its score
// parts change. The score itself comes from the engine, never from the model.
import { AiBudgetExceeded, AiDisabled, providerFor, teamSummary } from '@gp/ai';
import { getDb } from '@gp/db';
import { scoreTeam } from '@gp/engine';
import { buildInput } from '@gp/server';
import { error, json } from '@sveltejs/kit';
import { aiOffReason } from '#lib/server/ai.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	const off = aiOffReason();
	if (off) error(409, off);
	const body = (await request.json().catch(() => ({}))) as { ids?: string[]; game?: string };
	const ids = (body.ids ?? []).map(String);
	if (ids.length !== 3 || new Set(ids).size !== 3) error(400, 'Pass three different agent ids');
	const db = getDb();
	const x = buildInput(db, locals.profileId, body.game ?? 'zzz');
	const team = scoreTeam(ids, x);
	const name = (id: string) => x.characters.find((c) => c.id === id)?.name ?? id;
	try {
		return json(await teamSummary(db, providerFor(db, 'small'), team, name));
	} catch (e) {
		if (e instanceof AiDisabled) error(409, e.message);
		if (e instanceof AiBudgetExceeded) error(429, e.message);
		error(502, `The model could not answer: ${e instanceof Error ? e.message : e}`);
	}
};
