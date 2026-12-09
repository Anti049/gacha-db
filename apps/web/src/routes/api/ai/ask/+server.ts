// "Ask your roster" (Phase 9.6): POST { question, history?, game? } → the answer, plus every tool the model
// called (shown under the answer). The tools are read-only and see only the signed-in user's profile.
import { AiBudgetExceeded, AiDisabled, askRoster, type ChatMessage, providerFor, rosterTools } from '@gp/ai';
import { getDb } from '@gp/db';
import { error, json } from '@sveltejs/kit';
import { aiOffReason } from '#lib/server/ai.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	const off = aiOffReason();
	if (off) error(409, off);
	const body = (await request.json().catch(() => ({}))) as {
		question?: string;
		history?: ChatMessage[];
		game?: string;
	};
	const history = (body.history ?? [])
		.filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
		.map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
	const db = getDb();
	try {
		const res = await askRoster(
			providerFor(db, 'large'),
			rosterTools(db, locals.profileId, body.game ?? 'zzz'),
			String(body.question ?? ''),
			history,
		);
		return json({
			text: res.text,
			tools: res.toolCalls.map((c) => ({ name: c.name, args: c.args, error: c.error ?? null })),
			model: res.model,
		});
	} catch (e) {
		if (e instanceof AiDisabled) error(409, e.message);
		if (e instanceof AiBudgetExceeded) error(429, e.message);
		error(502, `The model could not answer: ${e instanceof Error ? e.message : e}`);
	}
};
