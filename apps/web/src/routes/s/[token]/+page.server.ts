// Read-only share page (Phase 9D.4): a profile's roster and builds for anyone with the link. No sign-in, and
// deliberately nothing else: no accounts, UIDs, alerts, pulls or AI. A revoked or unknown token is a 404.

import { getDb, t } from '@gp/db';
import type { BuildScore } from '@gp/engine';
import { error } from '@sveltejs/kit';
import { and, eq, isNull } from 'drizzle-orm';
import { readCache } from '#lib/server/cache.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, setHeaders }) => {
	const db = getDb();
	const link = db
		.select()
		.from(t.shareLinks)
		.where(and(eq(t.shareLinks.token, params.token), isNull(t.shareLinks.revokedAt)))
		.get();
	if (!link) error(404, 'This link was revoked or never existed');
	// Never indexed by search engines, never cached by shared proxies.
	setHeaders({ 'x-robots-tag': 'noindex', 'cache-control': 'private, no-store' });
	const profile = db
		.select({ name: t.profiles.name })
		.from(t.profiles)
		.where(eq(t.profiles.id, link.profileId))
		.get();
	const chars = new Map(
		db
			.select()
			.from(t.characters)
			.where(eq(t.characters.game, link.game))
			.all()
			.map((c) => [c.id, c]),
	);
	const weapons = new Map(
		db
			.select({ id: t.weapons.id, name: t.weapons.name })
			.from(t.weapons)
			.where(eq(t.weapons.game, link.game))
			.all()
			.map((w) => [w.id, w.name]),
	);
	const agents = db
		.select()
		.from(t.roster)
		.where(and(eq(t.roster.profileId, link.profileId), eq(t.roster.game, link.game)))
		.all()
		.flatMap((r) => {
			const c = chars.get(r.characterId);
			if (!c) return [];
			const discs = ((r.gear as { discs?: { setName: string | null }[] } | null)?.discs ?? [])
				.map((d) => d.setName)
				.filter(Boolean) as string[];
			const sets = [...new Set(discs)].map((s) => `${s} ×${discs.filter((d) => d === s).length}`);
			return [
				{
					id: c.id,
					name: c.name,
					iconUrl: c.iconUrl ?? null,
					attribute: c.attribute,
					rarity: c.rarity,
					level: r.level,
					rank: r.rank ?? 0,
					weapon: r.weaponId ? `${weapons.get(r.weaponId) ?? 'W-Engine'} R${r.weaponRank ?? 1}` : null,
					sets: sets.join(' · '),
					score: readCache<BuildScore>(link.profileId, 'builds', c.id)?.total ?? null,
				},
			];
		})
		.sort(
			(a, b) =>
				a.rarity.localeCompare(b.rarity) || (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name),
		);
	return { owner: profile?.name ?? 'A player', game: link.game, agents };
};
