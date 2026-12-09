// Your account over time (mockup ZZZ-Your-account-over-time): Polychrome income by month and source from
// HoYoLAB's ledger, pull statistics from the imported signal history, the read-only share link and the
// optional achievement checklist.

import { randomBytes } from 'node:crypto';
import { getDb, t } from '@gp/db';
import { pullStats } from '@gp/engine';
import { fail } from '@sveltejs/kit';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { rootUrl } from '#lib/hosts.ts';
import { readSettings, updateSettings } from '#lib/server/cache.ts';
import type { Actions, PageServerLoad } from './$types';

/** Ledger source keys (HoYoLAB's) → the mockup's labels and colours, in its legend order. */
const SOURCES: [string, string, string][] = [
	['daily_activity_rewards', 'Daily activity', '#d4f34a'],
	['growth_rewards', 'Development', '#8ec5ff'],
	['shiyu_rewards', 'Shiyu Defense', '#e37cf7'],
	['mail_rewards', 'Mail', '#f5c518'],
	['hollow_rewards', 'Hollow Zero', '#5ee0a6'],
	['event_rewards', 'Events', '#ff8a3d'],
	['other_rewards', 'Other', '#8a8a84'],
];

export const load: PageServerLoad = ({ locals, params, url }) => {
	const db = getDb();
	const game = params.game;
	const accountIds = db
		.select({ id: t.accounts.id })
		.from(t.accounts)
		.where(and(eq(t.accounts.profileId, locals.profileId), eq(t.accounts.game, game)))
		.all()
		.map((a) => a.id);
	const rows = accountIds.length
		? db
				.select()
				.from(t.ledger)
				.where(and(inArray(t.ledger.accountId, accountIds), eq(t.ledger.currency, 'polychrome')))
				.all()
		: [];
	// Several linked accounts add up per month; the last six months are shown, oldest first.
	const byMonth = new Map<string, Record<string, number>>();
	for (const r of rows) {
		const m = byMonth.get(r.month) ?? {};
		for (const [k, v] of Object.entries(r.sources)) m[k] = (m[k] ?? 0) + v;
		byMonth.set(r.month, m);
	}
	const months = [...byMonth.keys()]
		.sort()
		.slice(-6)
		.map((month) => {
			const src = byMonth.get(month) ?? {};
			return {
				month,
				label: new Date(`${month}-15`).toLocaleDateString('en-US', { month: 'short' }),
				total: Object.values(src).reduce((s, v) => s + v, 0),
				parts: SOURCES.map(([key, label, color]) => ({ key, label, color, value: src[key] ?? 0 })),
			};
		});
	// The running month: amount so far, a straight-line pace for the whole month, and the most volatile source.
	const nowMonth = new Date().toISOString().slice(0, 7);
	const cur = months.find((m) => m.month === nowMonth) ?? null;
	const dayOfMonth = new Date().getUTCDate();
	const daysIn = new Date(
		Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 0),
	).getUTCDate();
	const full = months.filter((m) => m.month !== nowMonth);
	const swing = SOURCES.map(([key, label]) => {
		const vals = full.map((m) => m.parts.find((p) => p.key === key)?.value ?? 0);
		return { label, range: vals.length ? Math.max(...vals) - Math.min(...vals) : 0 };
	}).sort((a, b) => b.range - a.range)[0];
	const summary = cur
		? `${cur.label === 'Dec' ? 'December' : new Date(`${cur.month}-15`).toLocaleDateString('en-US', { month: 'long' })} so far: ${cur.total.toLocaleString('en-US')} Polychromes, on pace for about ${(Math.round(((cur.total / dayOfMonth) * daysIn) / 100) * 100).toLocaleString('en-US')}.${swing && swing.range > 0 ? ` ${swing.label} are your biggest swing month to month.` : ''}`
		: null;

	const pulls = db
		.select()
		.from(t.pulls)
		.where(and(eq(t.pulls.profileId, locals.profileId), eq(t.pulls.game, game)))
		.all();
	const stats = pullStats(pulls);

	const share = db
		.select()
		.from(t.shareLinks)
		.where(
			and(
				eq(t.shareLinks.profileId, locals.profileId),
				eq(t.shareLinks.game, game),
				isNull(t.shareLinks.revokedAt),
			),
		)
		.get();

	const achOn = (readSettings(locals.profileId) as { achievements?: boolean }).achievements === true;
	const achievements = achOn
		? (() => {
				const list = db.select().from(t.achievements).where(eq(t.achievements.game, game)).all();
				const done = new Set(
					db
						.select({ id: t.achievementTicks.achievementId })
						.from(t.achievementTicks)
						.where(and(eq(t.achievementTicks.profileId, locals.profileId), eq(t.achievementTicks.game, game)))
						.all()
						.map((x) => x.id),
				);
				const cat = url.searchParams.get('cat');
				const categories = [...new Set(list.map((a) => a.category))].sort();
				const pick = cat && categories.includes(cat) ? cat : (categories[0] ?? null);
				return {
					total: list.length,
					done: done.size,
					categories: categories.map((c) => ({
						name: c,
						total: list.filter((a) => a.category === c).length,
						done: list.filter((a) => a.category === c && done.has(a.id)).length,
					})),
					category: pick,
					items: list
						.filter((a) => a.category === pick)
						.sort((a, b) => (a.grp ?? '').localeCompare(b.grp ?? '') || a.name.localeCompare(b.name))
						.map((a) => ({
							id: a.id,
							name: a.name,
							group: a.grp,
							description: a.description,
							rank: a.rank,
							done: done.has(a.id),
						})),
				};
			})()
		: null;

	return {
		title: 'Your account over time',
		months,
		max: Math.max(1, ...months.map((m) => m.total)),
		summary,
		legend: SOURCES.map(([, label, color]) => ({ label, color })),
		stats: {
			fifty: stats.fiftyFifty,
			avgPity: stats.avgPity,
			recentPity: stats.recentPity,
			sRanks: stats.sRanks,
			pulls: stats.pulls,
		},
		// On the root host when one is configured (share pages live there), else this origin.
		share: share ? { url: new URL(rootUrl(`/s/${share.token}`), url.origin).href } : null,
		achievements,
		achOn,
	};
};

export const actions: Actions = {
	// One live link per profile and game: making a new one revokes the old.
	share: async ({ locals, params }) => {
		const db = getDb();
		const now = new Date().toISOString();
		db.update(t.shareLinks)
			.set({ revokedAt: now })
			.where(
				and(
					eq(t.shareLinks.profileId, locals.profileId),
					eq(t.shareLinks.game, params.game),
					isNull(t.shareLinks.revokedAt),
				),
			)
			.run();
		db.insert(t.shareLinks)
			.values({
				token: randomBytes(18).toString('base64url'),
				profileId: locals.profileId,
				game: params.game,
			})
			.run();
		return { ok: true };
	},
	revoke: async ({ locals, params }) => {
		getDb()
			.update(t.shareLinks)
			.set({ revokedAt: new Date().toISOString() })
			.where(
				and(
					eq(t.shareLinks.profileId, locals.profileId),
					eq(t.shareLinks.game, params.game),
					isNull(t.shareLinks.revokedAt),
				),
			)
			.run();
		return { ok: true };
	},
	// Achievements are manual data, so the feature is opt-in per profile; the weekly job reads the wiki list.
	achievements: async ({ locals, request }) => {
		const on = (await request.formData()).get('on') === '1';
		updateSettings(locals.profileId, (s) => {
			s.achievements = on;
		});
		return { ok: true };
	},
	tick: async ({ locals, params, request }) => {
		const f = await request.formData();
		const id = String(f.get('id') ?? '');
		if (!id) return fail(400, { error: 'Missing achievement' });
		const db = getDb();
		const where = and(
			eq(t.achievementTicks.profileId, locals.profileId),
			eq(t.achievementTicks.game, params.game),
			eq(t.achievementTicks.achievementId, id),
		);
		if (f.get('done') === '1')
			db.insert(t.achievementTicks)
				.values({ profileId: locals.profileId, game: params.game, achievementId: id })
				.onConflictDoNothing()
				.run();
		else db.delete(t.achievementTicks).where(where).run();
		return { ok: true };
	},
};
