// Full-text search over the knowledge index (Phase 9C), shared by the Search page and the Ask tools.
// The index is the FTS5 table `search_index`, rebuilt by the worker's search job.
import { type Db, t } from '@gp/db';
import { and, eq, sql } from 'drizzle-orm';

export interface SearchHit {
	kind: string;
	ref: string;
	title: string;
	url: string;
	/** A short excerpt around the match, with the match wrapped in [ ]. */
	snippet: string;
}

/**
 * The user's words as an FTS5 query: each word quoted (so punctuation can't break the syntax) and matched
 * as a prefix, all words required. Returns null when nothing searchable is left.
 */
export function ftsQuery(q: string): string | null {
	const words = q
		.toLowerCase()
		.split(/[^\p{L}\p{N}]+/u)
		.filter((w) => w.length > 0)
		.slice(0, 8);
	return words.length ? words.map((w) => `"${w}"*`).join(' ') : null;
}

/** Best matches first (title matches weigh 5× body matches). Kinds narrow it: ['agent','lore',…]. */
export function searchIndex(
	db: Db,
	game: string,
	q: string,
	o: { limit?: number; kinds?: string[] } = {},
): SearchHit[] {
	const match = ftsQuery(q);
	if (!match) return [];
	const rows = db.all<SearchHit>(
		sql`SELECT kind, ref, title, url, snippet(search_index, 4, '[', ']', '…', 12) AS snippet
		    FROM search_index WHERE search_index MATCH ${match} AND game = ${game}
		    ORDER BY bm25(search_index, 0, 0, 0, 5, 1, 0) LIMIT ${Math.min(100, (o.limit ?? 20) * (o.kinds ? 4 : 1))}`,
	);
	return (o.kinds ? rows.filter((r) => o.kinds?.includes(r.kind)) : rows).slice(0, o.limit ?? 20);
}

/** Approved investment values for compareInvestments, keyed "<agent id>:M1" / ":W" (Phase 9C.5). */
export function approvedInvestments(db: Db, game: string): Map<string, number> {
	return new Map(
		db
			.select()
			.from(t.investmentValues)
			.where(and(eq(t.investmentValues.game, game), eq(t.investmentValues.status, 'approved')))
			.all()
			.map((v) => [`${v.characterId}:${v.investment}`, v.gain]),
	);
}
