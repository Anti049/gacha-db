// Data gaps (Phase 8.10): data that is missing even though every source says it is fine. Each check opens a
// gap once per key (data.gap) and resolves it when the data appears (data.gap.resolved). The admin inbox
// lists open gaps with a button to the matching manual-entry form.
import { type Db, t } from '@gp/db';
import { emit } from '@gp/db/events';
import { and, eq, isNull } from 'drizzle-orm';

const HOUR = 3600_000;
interface Found {
	key: string;
	game: string;
	kind: string;
	entityId: string | null;
	reason: string;
}

/** Every gap that exists right now. Pure reads, so tests can call it with fixture data. */
export function findGaps(db: Db, now = new Date()): Found[] {
	const out: Found[] = [];
	const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
	const versions = db.select().from(t.versions).all();
	const banners = db.select().from(t.banners).all();
	const characters = db.select().from(t.characters).all();
	const charIds = new Set(characters.map((c) => c.id));
	const weaponIds = new Set(
		db
			.select({ id: t.weapons.id })
			.from(t.weapons)
			.all()
			.map((w) => w.id),
	);

	for (const b of banners) {
		const v = versions.find((x) => x.game === b.game && x.version === b.version);
		if (!b.startAt && v && v.updateAt < ago(HOUR))
			out.push({
				key: `banner-start:${b.game}:${b.id}`,
				game: b.game,
				kind: 'banners',
				entityId: b.id,
				reason: `Banner "${b.channelName}" has no start time an hour after the ${b.version} update`,
			});
		for (const id of b.featuredIds)
			if (!(b.kind === 'weapon' ? weaponIds : charIds).has(id))
				out.push({
					key: `banner-featured:${b.game}:${b.id}:${id}`,
					game: b.game,
					kind: b.kind === 'weapon' ? 'weapons' : 'characters',
					entityId: id.replace(/^name:/, ''),
					reason: `Banner "${b.channelName}" features ${id.replace(/^name:/, '')}, who is not in the ${b.kind === 'weapon' ? 'W-Engine' : 'character'} list yet`,
				});
	}
	for (const v of versions)
		if (v.updateAt < ago(24 * HOUR) && !banners.some((b) => b.game === v.game && b.version === v.version))
			out.push({
				key: `version-banners:${v.game}:${v.version}`,
				game: v.game,
				kind: 'banners',
				entityId: null,
				reason: `Version ${v.version} updated a day ago but no banner for it was found`,
			});
	for (const c of characters) {
		const firstSeen = c.provenance.fetchedAt ? c.updatedAt : now.toISOString();
		if (c.released && !c.kit?.additionalAbility && firstSeen < ago(48 * HOUR))
			out.push({
				key: `kit:${c.game}:${c.id}`,
				game: c.game,
				kind: 'characters',
				entityId: c.id,
				reason: `${c.name} has no Additional Ability text after 2 days`,
			});
		if (!c.iconUrl && c.updatedAt < ago(24 * HOUR))
			out.push({
				key: `icon:${c.game}:${c.id}`,
				game: c.game,
				kind: 'characters',
				entityId: c.id,
				reason: `${c.name} has no icon`,
			});
	}
	for (const e of db.select().from(t.events).all())
		if (e.rewardTypes.includes('Polychromes') && e.currencyAmount == null && e.updatedAt < ago(6 * HOUR))
			out.push({
				key: `event-amount:${e.game}:${e.id}`,
				game: e.game,
				kind: 'events',
				entityId: e.id,
				reason: `"${e.name}" gives Polychromes but the amount is unknown`,
			});
	// A source is stale when its last success is older than three times its usual cadence (a day for the
	// daily sources, two hours for the frequent ones).
	const cadence: Record<string, number> = {
		'hoyolab-news': HOUR / 4,
		'hoyo-codes': HOUR,
		ennead: HOUR,
		'zzz-build': 6 * HOUR,
		'enka-store': 24 * HOUR,
		hoyowiki: 24 * HOUR,
	};
	for (const s of db.select().from(t.sourceHealth).all()) {
		const c = cadence[s.source];
		if (c && s.lastOk && s.lastOk < ago(3 * c))
			out.push({
				key: `stale:${s.source}`,
				game: 'zzz',
				kind: 'sources',
				entityId: s.source,
				reason: `${s.source} has not succeeded since ${s.lastOk}`,
			});
	}
	return out;
}

/** The gaps job: open new gaps, resolve the ones that went away. */
export function gapsJob(db: Db, now = new Date()) {
	const found = findGaps(db, now);
	const keys = new Set(found.map((g) => g.key));
	let opened = 0;
	let resolved = 0;
	for (const g of found) {
		const existing = db.select().from(t.dataGaps).where(eq(t.dataGaps.key, g.key)).get();
		if (existing && !existing.resolvedAt) continue;
		db.insert(t.dataGaps)
			.values({ ...g, detectedAt: now.toISOString(), resolvedAt: null })
			.onConflictDoUpdate({
				target: t.dataGaps.key,
				set: { reason: g.reason, detectedAt: now.toISOString(), resolvedAt: null },
			})
			.run();
		emit(db, 'data.gap', g);
		opened++;
	}
	for (const open of db.select().from(t.dataGaps).where(isNull(t.dataGaps.resolvedAt)).all()) {
		if (keys.has(open.key)) continue;
		db.update(t.dataGaps)
			.set({ resolvedAt: now.toISOString() })
			.where(and(eq(t.dataGaps.key, open.key)))
			.run();
		emit(db, 'data.gap.resolved', {
			key: open.key,
			game: open.game,
			kind: open.kind,
			entityId: open.entityId,
			reason: open.reason,
		});
		resolved++;
	}
	return { opened, resolved, open: found.length };
}
