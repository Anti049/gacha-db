// Turns what a merge changed into domain events for the notifier and engine (Phase 3 drains them).
// Only real changes produce events, so running a sync twice emits nothing the second time.
import type { RecordKind } from '@gp/core';
import type { Db } from '@gp/db';
import type { Rec } from './kinds';
import { emit } from './store';

/** The event types this module emits (banner.live / banner.ending / event.ending come from Phase 3 timers). */
export type SyncEvent =
	| 'character.new'
	| 'character.kit'
	| 'character.announced'
	| 'banner.scheduled'
	| 'event.new'
	| 'meta.changed'
	| 'code.new'
	| 'code.expired'
	| 'version.update';

/** Usage moves smaller than this (percentage points) are noise, not news. */
const USAGE_THRESHOLD = 2;

export function emitDiff(
	db: Db,
	game: string,
	kind: RecordKind,
	before: Map<string, Rec>,
	changed: Map<string, Rec>,
): number {
	let n = 0;
	const out = (type: SyncEvent, payload: Record<string, unknown>) => {
		emit(db, type, { game, ...payload });
		n++;
	};
	for (const [key, rec] of changed) {
		const old = before.get(key);
		switch (kind) {
			case 'characters':
				if (!old) out('character.new', { id: rec.id, name: rec.name });
				// Phase 9: a changed kit (new skills text, a beta kit going live) is re-read for rule proposals.
				else if (rec.kit && JSON.stringify(rec.kit) !== JSON.stringify(old.kit))
					out('character.kit', { id: rec.id, name: rec.name });
				break;
			case 'announcements':
				if (!old && rec.kind === 'character')
					out('character.announced', {
						name: rec.characterName ?? null,
						subject: rec.subject,
						postId: rec.postId,
					});
				break;
			case 'versions':
				if (!old || old.updateAt !== rec.updateAt)
					out('version.update', { version: rec.version, updateAt: rec.updateAt });
				break;
			case 'banners':
				if (!old)
					out('banner.scheduled', {
						id: rec.id,
						channelName: rec.channelName,
						featuredIds: rec.featuredIds,
						startAt: rec.startAt,
						endAt: rec.endAt,
					});
				break;
			case 'events':
				if (!old) out('event.new', { id: rec.id, name: rec.name, endAt: rec.endAt });
				break;
			case 'tiers': {
				// A new stats date: compare with the same character's latest earlier tier.
				const prev = [...before.values()]
					.filter((b) => b.characterId === rec.characterId && String(b.asOf) < String(rec.asOf))
					.sort((a, b) => String(b.asOf).localeCompare(String(a.asOf)))[0];
				const from = old ?? prev;
				if (from && from.tier !== rec.tier)
					out('meta.changed', {
						what: 'tier',
						characterId: rec.characterId,
						from: from.tier,
						to: rec.tier,
						role: rec.role,
					});
				break;
			}
			case 'usage': {
				const same = (b: Rec) =>
					b.mode === rec.mode &&
					b.stage === rec.stage &&
					JSON.stringify(b.members) === JSON.stringify(rec.members);
				const prev =
					old ??
					[...before.values()]
						.filter((b) => same(b) && String(b.asOf) < String(rec.asOf))
						.sort((a, b) => String(b.asOf).localeCompare(String(a.asOf)))[0];
				if (prev && Math.abs(Number(prev.appearance) - Number(rec.appearance)) > USAGE_THRESHOLD)
					out('meta.changed', {
						what: 'usage',
						mode: rec.mode,
						stage: rec.stage,
						members: rec.members,
						from: prev.appearance,
						to: rec.appearance,
					});
				break;
			}
			case 'codes':
				if (!old && !rec.expiredAt) out('code.new', { code: rec.code, rewards: rec.rewards });
				else if (old && !old.expiredAt && rec.expiredAt) out('code.expired', { code: rec.code });
				break;
			default:
				break;
		}
	}
	return n;
}
