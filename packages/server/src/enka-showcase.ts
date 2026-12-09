// Enka UID fallback (Phase 6.7): reads the public in-game showcase for a UID (up to the agents the player
// chose to show) and writes those agents to the roster with source 'enka'. Rows from HoYoLAB are never
// overwritten: they are complete and more exact. Fields per Enka's API docs (docs/zzz/api.md).
import { type Db, t } from '@gp/db';
import { emit } from '@gp/db/events';
import { getJson } from '@gp/http';
import { and, eq } from 'drizzle-orm';

interface EnkaShowcase {
	PlayerInfo?: {
		SocialDetail?: { ProfileDetail?: { Nickname?: string; Level?: number } };
		ShowcaseDetail?: {
			AvatarList?: {
				Id: number;
				Level: number;
				TalentLevel: number;
				Weapon?: { Id: number; Level: number; UpgradeLevel: number };
			}[];
		};
	};
}

export async function importEnkaShowcase(db: Db, profileId: number, uid: string) {
	if (!/^\d{8,10}$/.test(uid)) throw new Error('A ZZZ UID is 8 to 10 digits');
	const data = await getJson<EnkaShowcase>(`https://enka.network/api/zzz/uid/${uid}`, { minGapMs: 2000 });
	const list = data.PlayerInfo?.ShowcaseDetail?.AvatarList ?? [];
	let written = 0;
	for (const a of list) {
		const characterId = String(a.Id);
		const existing = db
			.select()
			.from(t.roster)
			.where(
				and(
					eq(t.roster.profileId, profileId),
					eq(t.roster.game, 'zzz'),
					eq(t.roster.characterId, characterId),
				),
			)
			.get();
		if (existing?.source === 'hoyolab') continue;
		const row = {
			profileId,
			game: 'zzz',
			characterId,
			level: a.Level,
			rank: a.TalentLevel,
			weaponId: a.Weapon ? String(a.Weapon.Id) : null,
			weaponRank: a.Weapon ? a.Weapon.UpgradeLevel : null,
			gear: { weaponLevel: a.Weapon?.Level ?? null },
			source: 'enka',
			updatedAt: new Date().toISOString(),
		};
		db.insert(t.roster)
			.values(row)
			.onConflictDoUpdate({ target: [t.roster.profileId, t.roster.game, t.roster.characterId], set: row })
			.run();
		written++;
	}
	if (written) emit(db, 'roster.changed', { profileId, game: 'zzz', source: 'enka', changes: [] });
	return {
		nickname: data.PlayerInfo?.SocialDetail?.ProfileDetail?.Nickname ?? null,
		shown: list.length,
		written,
	};
}
