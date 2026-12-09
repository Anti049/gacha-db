// What every game adapter provides. The worker only talks to this interface,
// so adding a game (Phase 10) never touches the worker or the engine.
import type {
	Announcement,
	Banner,
	Build,
	CatalogItem,
	Character,
	Code,
	GameEvent,
	GameId,
	GameVersion,
	Provenance,
	TierRow,
	UsageRow,
	Weapon,
} from './index';

/**
 * A partial record from one source. Sources often know only some fields (the wiki knows the faction,
 * not the icon); the merge step combines patches from several sources into full rows.
 */
export type Patch<T> = Partial<T> & { provenance: Provenance };

export interface SourceResult<T> {
	records: Patch<T>[];
	/** Raw response bodies, saved as snapshots so a parser fix can re-run without refetching. */
	raw: { key: string; body: string }[];
	/** Names the source could not match to a known id; logged for review instead of guessed. */
	unmatched?: string[];
}

/** What a source may read while it runs: rows already in the database, for name → id matching. */
export interface SourceContext {
	since?: string;
	known: {
		characters: { id: string; name: string; fullName?: string }[];
		weapons: { id: string; name: string }[];
	};
}

export interface Source<T> {
	id: string; // 'enka-store', 'hoyowiki', ...
	cadence: string; // cron expression, used by the scheduler (Phase 3)
	beta?: boolean; // only runs when the profile opts into beta data
	/** Off unless enabled in Settings → Data sources (e.g. a source that needs a headless browser). */
	optional?: boolean;
	run(ctx: SourceContext): Promise<SourceResult<T>>;
	/**
	 * Phase 13.3: the parse step alone, over stored raw responses (the newest body per snapshot key). After a
	 * parser fix, `cli.ts renormalise <source>` re-reads what was saved instead of fetching again, so no data
	 * is lost for the days the source was broken. Only sources that save their raw responses have it.
	 */
	parse?(raw: RawBodies, ctx: SourceContext): Omit<SourceResult<T>, 'raw'>;
}

/** Stored raw bodies by snapshot key; `need` returns one or says which is missing. */
export class RawBodies {
	constructor(private readonly bodies: Map<string, string>) {}
	need(key: string): string {
		const b = this.bodies.get(key);
		if (b === undefined) throw new Error(`no stored response "${key}"`);
		return b;
	}
	get(key: string): string | undefined {
		return this.bodies.get(key);
	}
}

/** Every kind of record a source can produce, and the record type for each. */
export interface RecordKinds {
	characters: Character;
	weapons: Weapon;
	banners: Banner;
	events: GameEvent;
	announcements: Announcement;
	versions: GameVersion;
	tiers: TierRow;
	usage: UsageRow;
	codes: Code;
	catalog: CatalogItem;
	builds: Build;
}
export type RecordKind = keyof RecordKinds;

export interface GameAdapter {
	game: GameId;
	labels: { character: string; weapon: string; rank: string; currency: string; ticket: string };
	pity: { character: PityRules; weapon: PityRules };
	sources: { [K in RecordKind]: Source<RecordKinds[K]>[] };
	/** Which source wins for each field; first in the list wins when both have a value. */
	precedence: Record<string, string[]>;
}

export interface PityRules {
	baseRate: number;
	softStart: number;
	softStep: number;
	hard: number;
	featuredChance: number;
	guaranteeAfterLoss: boolean;
}
