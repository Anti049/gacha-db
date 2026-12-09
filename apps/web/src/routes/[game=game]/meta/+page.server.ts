// Meta & Patch (mockup ZZZ-Meta-Patch.dc.html): usage trends of the top teams over the last four usage
// snapshots, your own tier list (S/A/B, seeded from the synced tiers, dragged to re-rank), what changed in
// the current version (new agents, W-Engines and Bangboo, tier moves), and upcoming agents with the beta
// opt-in. The AI patch impact (Phase 9.7) sits on top when there is one.

import { cachedPatch } from '@gp/ai';
import type { GameId } from '@gp/core';
import { getDb, t } from '@gp/db';
import { fail } from '@sveltejs/kit';
import { and, desc, eq } from 'drizzle-orm';
import { requireAdmin } from '#lib/server/admin.ts';
import { aiOffReason } from '#lib/server/ai.ts';
import { characterIndex, readSettings, updateSettings } from '#lib/server/cache.ts';
import { serverReader } from '#lib/server/reader.ts';
import { runJob } from '#lib/server/worker.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const db = getDb();
	const tiers = db
		.select()
		.from(t.tiers)
		.where(eq(t.tiers.game, params.game))
		.orderBy(desc(t.tiers.asOf))
		.all();
	const dates = [...new Set(tiers.map((r) => r.asOf))];
	const [now, prev] = dates;
	const before = new Map(tiers.filter((r) => r.asOf === prev).map((r) => [r.characterId, r.tier]));
	const moves = prev
		? tiers
				.filter((r) => r.asOf === now && before.has(r.characterId) && before.get(r.characterId) !== r.tier)
				.map((r) => ({ id: r.characterId, from: before.get(r.characterId), to: r.tier }))
		: [];
	const usage = db
		.select()
		.from(t.teamUsage)
		.where(eq(t.teamUsage.game, params.game))
		.orderBy(desc(t.teamUsage.asOf), desc(t.teamUsage.appearance))
		.all();
	const settings = readSettings(locals.profileId);
	// Usage trends: the latest snapshot's top 4 teams, with their share in each of the last 4 snapshots.
	const snaps = [...new Set(usage.map((u) => u.asOf))].slice(0, 4).reverse();
	const key = (ids: string[]) => [...ids].sort().join('+');
	const seen = new Set<string>();
	const trends = usage
		.filter((u) => u.asOf === usage[0]?.asOf)
		.filter((u) => !seen.has(key(u.members)) && seen.add(key(u.members)))
		.slice(0, 4)
		.map((u) => {
			const series = snaps.map((d) =>
				Math.max(
					0,
					...usage.filter((x) => x.asOf === d && key(x.members) === key(u.members)).map((x) => x.appearance),
				),
			);
			const first = series.find((x) => x > 0) ?? 0;
			const last = series[series.length - 1] ?? 0;
			const trend =
				series.length < 2 || Math.abs(last - first) < 1 ? 'steady' : last > first ? 'rising' : 'falling';
			return { members: u.members, now: u.appearance, series, trend };
		});
	// My tier list: owned agents plus the newest ones, at your tier or the synced one mapped to S/A/B.
	const reader = serverReader(locals.profileId, params.game as GameId);
	const version = (await reader.version?.()) ?? null;
	const owned = db
		.select({ id: t.roster.characterId })
		.from(t.roster)
		.where(and(eq(t.roster.profileId, locals.profileId), eq(t.roster.game, params.game)))
		.all()
		.map((r) => r.id);
	const chars = db.select().from(t.characters).where(eq(t.characters.game, params.game)).all();
	const recent = chars.filter((c) => !c.released || (version && c.kit?.version === version)).map((c) => c.id);
	const synced = new Map(tiers.filter((r) => r.asOf === now).map((r) => [r.characterId, r.tier]));
	const toLetter = (tier: string | undefined) =>
		tier === 'T0' ? 'S' : tier === 'T0.5' ? 'A' : tier ? 'B' : '?';
	const mine = (settings.myTiers ?? {}) as Record<string, string>;
	const pool = [...new Set([...owned, ...recent])];
	const myList = pool.map((id) => ({
		id,
		tier:
			mine[id] && ['S', 'A', 'B', '?'].includes(mine[id] ?? '')
				? (mine[id] as string)
				: toLetter(synced.get(id)),
	}));
	// What changed in this version: agents, W-Engines and Bangboo whose release version is the current one.
	const changed = version
		? [
				...chars
					.filter((c) => c.kit?.version === version)
					.map((c) => ({
						kind: 'AGENT',
						text: `${c.name} (${c.attributeVariant ?? c.attribute} · ${c.role})`,
					})),
				...(() => {
					const w = db
						.select()
						.from(t.weapons)
						.where(eq(t.weapons.game, params.game))
						.all()
						.filter((x) => x.version === version && x.rarity === 'S');
					return w.length ? [{ kind: 'ENGINE', text: w.map((x) => x.name).join(' · ') }] : [];
				})(),
				...db
					.select()
					.from(t.catalog)
					.where(and(eq(t.catalog.game, params.game), eq(t.catalog.kind, 'bangboo')))
					.all()
					.filter((b) => (b.data as { version?: string } | null)?.version === version)
					.map((b) => ({ kind: 'BANGBOO', text: b.name })),
			]
		: [];
	const released = new Set(chars.filter((c) => c.released).map((c) => c.name));
	const upcoming = ((await reader.announced?.()) ?? []).filter((a) => !released.has(a.name)).slice(0, 4);
	return {
		trends,
		snapCount: snaps.length,
		version,
		myList,
		changed,
		upcoming: upcoming.map((a) => ({ ...a, char: chars.find((c) => c.name === a.name) ?? null })),
		title: 'Meta & Patch',
		dates,
		moves,
		usage: usage.filter((u) => u.asOf === usage[0]?.asOf).slice(0, 20),
		myTiers: (settings.myTiers ?? {}) as Record<string, string>,
		beta: settings.beta === true,
		chars: characterIndex(params.game),
		// Phase 9.7: what the latest version means for this profile, when AI wrote it.
		ai: aiOffReason() === null,
		patch: cachedPatch(db, locals.profileId),
		isAdmin: locals.user?.role === 'admin',
	};
};

const TIERS = ['', 'S', 'A', 'B', '?', 'T0', 'T0.5', 'T1', 'T1.5', 'T2', 'T3'];
export const actions: Actions = {
	/** Admins can ask for the patch impact again (e.g. after the notice was edited or AI was turned on). */
	patch: async ({ locals }) => {
		requireAdmin(locals.user);
		const r = await runJob('patch', true);
		return r.ok ? { ok: true } : fail(502, { error: r.status });
	},
	/** "Reset to synced tiers": forget your own tiers. */
	resetTiers: async ({ locals }) => {
		updateSettings(locals.profileId, (s) => {
			s.myTiers = {};
		});
		return { ok: true };
	},
	/** Beta kit data opt-in (the same setting as on Settings). */
	beta: async ({ locals }) => {
		updateSettings(locals.profileId, (s) => {
			s.beta = s.beta !== true;
		});
		return { ok: true };
	},
	myTier: async ({ request, locals }) => {
		const f = await request.formData();
		const id = String(f.get('id') ?? '');
		const tier = String(f.get('tier') ?? '');
		if (!id || !TIERS.includes(tier)) return fail(400, { error: 'Unknown tier' });
		updateSettings(locals.profileId, (s) => {
			const mine = { ...((s.myTiers as Record<string, string>) ?? {}) };
			if (tier) mine[id] = tier;
			else delete mine[id];
			s.myTiers = mine;
		});
		return { ok: true };
	},
};
