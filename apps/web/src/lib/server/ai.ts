// The web side of AI assist (Phase 9): whether AI panels show, the rule review queue with its decisions,
// and the provider for each use. Scores only change through approved rules; every decision is audited
// and can be undone.
import { aiUnavailable, readAiConfig } from '@gp/ai';
import { getDb, t } from '@gp/db';
import { emit } from '@gp/db/events';
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { audit, requireAdmin } from './admin.ts';

type User = App.Locals['user'];

/** Why AI panels are hidden, or null when they show. Every AI panel checks this. */
export const aiOffReason = () => aiUnavailable(readAiConfig(getDb()));

export interface Proposal {
	id: number;
	kind: string;
	a: string;
	aName: string;
	b: string;
	bLabel: string;
	points: number;
	why: string;
	quote: string | null;
	url: string | null;
	model: string;
}

const nameMap = (game: string) =>
	new Map(
		getDb()
			.select({ id: t.characters.id, name: t.characters.name })
			.from(t.characters)
			.where(eq(t.characters.game, game))
			.all()
			.map((c) => [c.id, c.name]),
	);

/** A proposal's second half in words: an agent, a tag, or the AA condition. */
function bLabel(kind: string, b: string, names: Map<string, string>): string {
	if (kind === 'tag') return b;
	if (kind === 'aa') {
		try {
			const c = JSON.parse(b) as {
				roles?: string[];
				attributes?: string[];
				sameFaction?: boolean;
				sameAttribute?: boolean;
			};
			const parts = [
				...(c.roles ?? []).map((r) => `a ${r} agent`),
				...(c.attributes ?? []).map((a) => `an ${a} agent`),
				...(c.sameFaction ? ['same Faction'] : []),
				...(c.sameAttribute ? ['same Attribute'] : []),
			];
			return `active with ${parts.join(' or ')}`;
		} catch {
			return b;
		}
	}
	return names.get(b) ?? b;
}

export function reviewQueue(game: string): Proposal[] {
	const names = nameMap(game);
	return getDb()
		.select()
		.from(t.rules)
		.where(and(eq(t.rules.game, game), eq(t.rules.status, 'proposed')))
		.orderBy(desc(t.rules.id))
		.all()
		.map((r) => ({
			id: r.id,
			kind: r.kind,
			a: r.a,
			aName: names.get(r.a) ?? r.a,
			b: r.b ?? '',
			bLabel: bLabel(r.kind, r.b ?? '', names),
			points: r.points,
			why: r.why,
			quote: r.quote,
			url: r.provenance?.url ?? null,
			model: r.provenance?.source?.replace(/^ai:/, '') ?? 'AI',
		}));
}

export const pendingCount = (game: string) =>
	getDb()
		.select({ id: t.rules.id })
		.from(t.rules)
		.where(and(eq(t.rules.game, game), eq(t.rules.status, 'proposed')))
		.all().length;

/** The most recent decision, for the Undo link. */
export function lastDecision(game: string) {
	const r = getDb()
		.select()
		.from(t.rules)
		.where(and(eq(t.rules.game, game), isNotNull(t.rules.decidedAt)))
		.orderBy(desc(t.rules.decidedAt))
		.get();
	return r && r.status !== 'proposed' ? { id: r.id, status: r.status, label: `${r.why}` } : null;
}

/** Applies an approval's side effects: tags and AA conditions live in their own tables. */
function applyApproval(r: typeof t.rules.$inferSelect) {
	const db = getDb();
	if (r.kind === 'tag' && r.b)
		db.insert(t.characterTags)
			.values({ game: r.game, characterId: r.a, tag: r.b, origin: 'ai', why: r.why })
			.onConflictDoNothing()
			.run();
	if (r.kind === 'aa' && r.b) {
		const condition = JSON.parse(r.b) as Record<string, unknown>;
		db.insert(t.aaOverrides)
			.values({ game: r.game, characterId: r.a, condition })
			.onConflictDoUpdate({ target: [t.aaOverrides.game, t.aaOverrides.characterId], set: { condition } })
			.run();
	}
}
function revertApproval(r: typeof t.rules.$inferSelect) {
	const db = getDb();
	if (r.kind === 'tag' && r.b)
		db.delete(t.characterTags)
			.where(
				and(
					eq(t.characterTags.game, r.game),
					eq(t.characterTags.characterId, r.a),
					eq(t.characterTags.tag, r.b),
					eq(t.characterTags.origin, 'ai'),
				),
			)
			.run();
	if (r.kind === 'aa')
		db.delete(t.aaOverrides)
			.where(and(eq(t.aaOverrides.game, r.game), eq(t.aaOverrides.characterId, r.a)))
			.run();
}

/**
 * Approve (optionally with edited points and reason) or reject a proposal. Approval emits rule.approved,
 * which makes the worker recompute every profile's scores; rejection changes nothing but the status.
 */
export function decide(
	user: User,
	id: number,
	decision: 'approved' | 'rejected',
	edit: { points?: number; why?: string } = {},
) {
	requireAdmin(user);
	const db = getDb();
	const r = db.select().from(t.rules).where(eq(t.rules.id, id)).get();
	if (r?.status !== 'proposed') return false;
	const points =
		edit.points === undefined || r.kind === 'tag' || r.kind === 'aa'
			? r.points
			: Math.max(-20, Math.min(20, Math.round(edit.points)));
	const why = edit.why?.trim() || r.why;
	const kind = r.kind === 'synergy' || r.kind === 'anti' ? (points >= 0 ? 'synergy' : 'anti') : r.kind;
	db.update(t.rules)
		.set({ status: decision, points, why, kind, decidedAt: new Date().toISOString(), decidedBy: user.id })
		.where(eq(t.rules.id, id))
		.run();
	if (decision === 'approved') {
		applyApproval({ ...r, points, why, kind });
		emit(db, 'rule.approved', { game: r.game, id, a: r.a, b: r.b });
	}
	audit(
		user,
		`rule.${decision}`,
		r.game,
		'rules',
		String(id),
		{ points: r.points, why: r.why },
		{ points, why },
	);
	return true;
}

/** Undo the latest decision: back to proposed, with an approval's effects removed and scores recomputed. */
export function undoLast(user: User, game: string) {
	requireAdmin(user);
	const db = getDb();
	const last = lastDecision(game);
	if (!last) return false;
	const r = db.select().from(t.rules).where(eq(t.rules.id, last.id)).get();
	if (!r) return false;
	db.update(t.rules)
		.set({ status: 'proposed', decidedAt: null, decidedBy: null })
		.where(eq(t.rules.id, r.id))
		.run();
	if (r.status === 'approved') {
		revertApproval(r);
		emit(db, 'rule.approved', { game: r.game, id: r.id, undone: true });
	}
	audit(user, 'rule.undo', r.game, 'rules', String(r.id), { status: r.status }, { status: 'proposed' });
	return true;
}
