// Guides (mockup ZZZ-Guides.dc.html): one index of basics, activity strategies, agent and team guides —
// wiki pages (credited), external guides (linked), AI drafts (marked until approved), approved guides and
// guides admins write here.

import { getDb, t } from '@gp/db';
import { fail } from '@sveltejs/kit';
import { and, desc, eq } from 'drizzle-orm';
import { audit, requireAdmin } from '#lib/server/admin.ts';
import { characterIndex } from '#lib/server/cache.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const guides = getDb()
		.select({
			id: t.guides.id,
			category: t.guides.category,
			label: t.guides.label,
			title: t.guides.title,
			status: t.guides.status,
			url: t.guides.url,
		})
		.from(t.guides)
		.where(eq(t.guides.game, params.game))
		.orderBy(desc(t.guides.updatedAt))
		.all();
	// Approved and your own first, then wiki, drafts, external.
	const rank: Record<string, number> = { approved: 0, yours: 1, wiki: 2, draft: 3, external: 4 };
	guides.sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9));
	const isAdmin = locals.user?.role === 'admin';
	// 9C.5: investment values the AI proposed, waiting for an admin (shown to admins only).
	const proposals = isAdmin
		? getDb()
				.select()
				.from(t.investmentValues)
				.where(and(eq(t.investmentValues.game, params.game), eq(t.investmentValues.status, 'proposed')))
				.all()
		: [];
	return { title: 'Guides', guides, isAdmin, proposals, chars: isAdmin ? characterIndex(params.game) : {} };
};

const key = (f: FormData) => ({
	characterId: String(f.get('id') ?? ''),
	investment: String(f.get('investment') ?? ''),
});
const where = (game: string, k: { characterId: string; investment: string }) =>
	and(
		eq(t.investmentValues.game, game),
		eq(t.investmentValues.characterId, k.characterId),
		eq(t.investmentValues.investment, k.investment),
	);

export const actions: Actions = {
	/** Approve a proposed value, optionally with an edited gain (0–15 points per team). */
	approveValue: async ({ request, params, locals }) => {
		requireAdmin(locals.user);
		const f = await request.formData();
		const k = key(f);
		const gain = Number(f.get('gain'));
		if (!Number.isFinite(gain) || gain < 0 || gain > 15)
			return fail(400, { error: 'Gain is 0 to 15 points per team' });
		getDb()
			.update(t.investmentValues)
			.set({ status: 'approved', gain, updatedAt: new Date().toISOString() })
			.where(where(params.game, k))
			.run();
		audit(
			locals.user,
			'investment.approve',
			params.game,
			'investment',
			`${k.characterId}:${k.investment}`,
			null,
			{ gain },
		);
		return { ok: true };
	},
	rejectValue: async ({ request, params, locals }) => {
		requireAdmin(locals.user);
		const k = key(await request.formData());
		getDb()
			.update(t.investmentValues)
			.set({ status: 'rejected', updatedAt: new Date().toISOString() })
			.where(where(params.game, k))
			.run();
		audit(
			locals.user,
			'investment.reject',
			params.game,
			'investment',
			`${k.characterId}:${k.investment}`,
			null,
			null,
		);
		return { ok: true };
	},
};
