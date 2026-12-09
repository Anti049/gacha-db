// The apps' local copy (Phase 12B.3/12B.7), both directions, with no database code so the server and the
// native app share it: buildSnapshot() reads a GameReader into a Snapshot; snapshotReader() turns a Snapshot
// back into a GameReader for the offline screens. A round trip gives the shared views the same data.
import {
	type CatalogKind,
	type GameEvent,
	SNAPSHOT_SCHEMA,
	type Snapshot,
	type SnapshotIcon,
} from '@gp/core';
import type { GameReader } from './reader';

const CATALOG: CatalogKind[] = ['disc', 'bangboo', 'material', 'enemy'];

/** SHA-256 hex of a string (Web Crypto: works in Bun, browsers and the Tauri webview). */
async function sha256(text: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface SnapshotExtras {
	profileId: number;
	profileName: string;
	events: GameEvent[];
	/** Every engine_cache row of the profile and game, as "kind:key" → data. */
	engine: Record<string, unknown>;
	icons: SnapshotIcon[];
	pages?: Snapshot['pages'];
	/** The profile's editable rows with versions (12C); part of the ETag, so an edit gives a new copy. */
	own?: Snapshot['own'];
	now?: Date;
}

/** Reads everything the shared screens need. The ETag covers the content only, so a rebuild with unchanged data keeps it. */
export async function buildSnapshot(r: GameReader, x: SnapshotExtras): Promise<Snapshot> {
	const [characters, weapons, banners, tiers, usage, rules, roster, wishlist, account, owned, projected] =
		await Promise.all([
			r.characters(),
			r.weapons(),
			r.banners(),
			r.tiers(),
			r.usage(),
			r.rules(),
			r.roster(),
			r.wishlist(),
			r.account(),
			r.teams('owned'),
			r.teams('projected'),
		]);
	const catalog: Snapshot['catalog'] = {};
	if (r.catalog) for (const k of CATALOG) catalog[k] = await r.catalog(k);
	const content = {
		schema: SNAPSHOT_SCHEMA,
		game: r.game,
		profileId: x.profileId,
		profileName: x.profileName,
		syncedAt: await r.syncedAt(),
		version: (await r.version?.()) ?? null,
		characters,
		weapons,
		banners,
		events: x.events,
		tiers,
		usage,
		rules,
		roster,
		wishlist,
		account,
		teams: { owned, projected },
		engine: x.engine,
		catalog,
		builds: (await r.builds?.()) ?? [],
		codes: (await r.codes?.()) ?? [],
		announced: (await r.announced?.()) ?? [],
		icons: x.icons,
		...(x.pages ? { pages: x.pages } : {}),
		...(x.own ? { own: x.own } : {}),
	};
	const etag = await sha256(JSON.stringify(content));
	return { ...content, builtAt: (x.now ?? new Date()).toISOString(), etag };
}

/**
 * A GameReader over a stored snapshot. `iconSrc` maps an icon (kind and id) to a displayable URL, e.g. the
 * data: URL of the copy in the app's offline database; icons it cannot map keep their stored URL, which simply
 * fails to load offline and shows the initials tile.
 */
export function snapshotReader(
	s: Snapshot,
	iconSrc: (kind: SnapshotIcon['kind'], id: string) => string | null = () => null,
): GameReader {
	const withIcon = <T extends { id: string; iconUrl?: string | null }>(
		rows: T[],
		kind: SnapshotIcon['kind'],
	) =>
		rows.map((row) => {
			const src = iconSrc(kind, row.id);
			return src ? { ...row, iconUrl: src } : row;
		});
	const characters = withIcon(s.characters, 'character');
	const weapons = withIcon(s.weapons, 'weapon');
	return {
		game: s.game,
		characters: async () => characters,
		weapons: async () => weapons,
		banners: async () => s.banners,
		tiers: async () => s.tiers,
		usage: async () => s.usage,
		rules: async () => s.rules,
		roster: async () => s.roster,
		wishlist: async () => s.wishlist,
		account: async () => s.account,
		teams: async (pool) => s.teams[pool],
		engine: async (kind, key) => s.engine[`${kind}:${key}`] ?? null,
		catalog: async (kind) => withIcon(s.catalog[kind] ?? [], 'item'),
		builds: async () => s.builds,
		syncedAt: async () => s.syncedAt,
		version: async () => s.version,
		codes: async () => s.codes,
		announced: async () => s.announced,
	};
}
