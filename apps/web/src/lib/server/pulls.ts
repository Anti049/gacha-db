// The Pulls & Resources page's data (moved out of its route so the apps' local copy can carry it too, 12B):
// the shared view and pity rules, the target's build materials against your inventory with a Battery
// estimate, your income sources and the earning activities you have ticked off.
import type { GameId } from '@gp/core';
import { getDb, t } from '@gp/db';
import { farmingPlan, ZZZ_RECURRING } from '@gp/engine';
import { ADAPTERS, goalsPlan } from '@gp/server';
import { pullsView } from '@gp/ui/data';
import { and, eq } from 'drizzle-orm';
import { readSettings } from './cache.ts';
import { serverReader } from './reader.ts';

/** `targetParam`: ?target=<agent id>; null picks the top pull priority on a banner, else the first agent banner. */
export async function pullsData(profileId: number, game: GameId, targetParam: string | null) {
	const db = getDb();
	const reader = serverReader(profileId, game);
	const v = await pullsView(reader);
	// The target: ?target=<agent id>, else the top pull priority on a banner, else the first agent banner.
	const agentBanners = v.banners.filter((b) => b.kind === 'character');
	const targetId =
		targetParam ?? v.priority.find((p) => p.banner)?.id ?? agentBanners[0]?.featuredIds[0] ?? null;
	const chars = await reader.characters();
	const weapons = await reader.weapons();
	const target = targetId ? (chars.find((c) => c.id === targetId) ?? null) : null;
	// Build her: the target's full-build materials against your inventory, and the Battery to farm the rest.
	const build = target
		? db
				.select()
				.from(t.builds)
				.where(and(eq(t.builds.game, game), eq(t.builds.characterId, target.id)))
				.get()
		: null;
	const { inventory, materials } = goalsPlan(db, profileId, game);
	const mats = (build?.materials ?? []).map((m) => ({
		name: m.name,
		need: m.count,
		have: inventory.get(m.name) ?? 0,
		activity: materials.get(m.name)?.activity ?? null,
	}));
	const farm = mats.length
		? farmingPlan([build?.materials.filter((m) => m.name !== 'Denny') ?? []], inventory, materials)
		: null;
	const settings = readSettings(profileId);
	return {
		v,
		rules: (ADAPTERS[game] ?? ADAPTERS.zzz)?.pity ?? null,
		target: target
			? {
					id: target.id,
					name: target.name,
					iconUrl: target.iconUrl ?? null,
					attribute: target.attribute,
					banner: agentBanners.find((b) => b.featuredIds.includes(target.id)) ?? null,
					signature: weapons.find((w) => w.signatureFor === target.id)?.name ?? null,
				}
			: null,
		choices: agentBanners.flatMap((b) =>
			b.featuredIds.map((id) => ({ id, name: chars.find((c) => c.id === id)?.name ?? id })),
		),
		mats,
		farm: farm ? { battery: farm.totalBattery, days: farm.days } : null,
		recurring: ZZZ_RECURRING,
		income: ((settings.income as { enabled?: string[] } | undefined)?.enabled ??
			ZZZ_RECURRING.filter((r) => r.enabledByDefault).map((r) => r.id)) as string[],
		earned: ((settings.earned as string[] | undefined) ?? []) as string[],
	};
}
