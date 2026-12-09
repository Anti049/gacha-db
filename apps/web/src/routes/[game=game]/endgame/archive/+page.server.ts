// Endgame archive (mockup ZZZ-Endgame-archive): every Shiyu Defense and Deadly Assault cycle since the first
// sync, newest first, with your result; the selected cycle's stage page (buff, enemies and weaknesses per
// stage, your squad for it) and the teams people cleared with, from zzz-build's usage while it ran.

import { getDb, t } from '@gp/db';
import { and, desc, eq } from 'drizzle-orm';
import { characterIndex } from '#lib/server/cache.ts';
import { squadPicker } from '#lib/server/endgame.ts';
import type { PageServerLoad } from './$types';

const MODE_NAME: Record<string, string> = { shiyu: 'Shiyu Defense', 'deadly-assault': 'Deadly Assault' };
const day = (iso: string | null) =>
	iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '?';

/** Your result for a cycle, from the run summary HoYoLAB returned (shapes from the sidecar's map_* helpers). */
function result(mode: string, s: Record<string, unknown> | undefined): string | null {
	if (!s) return null;
	if (mode === 'deadly-assault') {
		if (s.hasData === false) return 'Not attempted';
		const score = Number(s.totalScore ?? 0);
		return `${score.toLocaleString('en-US')} · ${Number(s.totalStars ?? 0)} of 9 stars`;
	}
	return s.cleared ? 'Full clear' : 'Not fully cleared';
}

export const load: PageServerLoad = ({ locals, params, url }) => {
	const db = getDb();
	const game = params.game;
	const chars = characterIndex(game);
	const nameOf = (id: string) => chars[id]?.name ?? id;
	const accounts = db
		.select({ id: t.accounts.id })
		.from(t.accounts)
		.where(and(eq(t.accounts.profileId, locals.profileId), eq(t.accounts.game, game)))
		.all()
		.map((a) => a.id);
	const runs = db
		.select()
		.from(t.endgameRuns)
		.where(eq(t.endgameRuns.game, game))
		.all()
		.filter((r) => accounts.includes(r.accountId));
	/** A run belongs to a cycle by id, or by start day when the cycle's dates were estimated. */
	const runFor = (c: typeof t.endgameCycles.$inferSelect) =>
		runs.find(
			(r) =>
				r.mode === c.mode && (r.cycleId === c.cycleId || r.startAt?.slice(0, 10) === c.startAt.slice(0, 10)),
		);
	const rows = db
		.select()
		.from(t.endgameCycles)
		.where(eq(t.endgameCycles.game, game))
		.orderBy(desc(t.endgameCycles.startAt))
		.all();
	const oldest = rows.at(-1);
	// "current" and "previous" read better than dates for the two newest cycles of each mode.
	const seen: Record<string, number> = {};
	const cycles = rows.map((c) => {
		seen[c.mode] = (seen[c.mode] ?? 0) + 1;
		const n = seen[c.mode] ?? 1;
		const when =
			n === 1 && !c.closedAt
				? 'current cycle'
				: n <= 2
					? 'previous cycle'
					: `${day(c.startAt)} – ${day(c.endAt)}`;
		return {
			key: `${c.mode}:${c.cycleId}`,
			mode: c.mode,
			title: `${MODE_NAME[c.mode] ?? c.mode} · ${when}`,
			dates: `${day(c.startAt)} – ${c.endAt ? day(c.endAt) : 'end date not known yet'}`,
			current: !c.closedAt,
			result: result(c.mode, runFor(c)?.summary),
			first: c === oldest,
		};
	});
	const want = url.searchParams.get('cycle');
	const sel = rows.find((c) => `${c.mode}:${c.cycleId}` === want) ?? rows[0] ?? null;

	let selected = null;
	if (sel) {
		const usage = db
			.select()
			.from(t.teamUsage)
			.where(and(eq(t.teamUsage.game, game), eq(t.teamUsage.mode, sel.mode)))
			.orderBy(desc(t.teamUsage.asOf))
			.all();
		const latest = usage.filter((u) => u.asOf === usage[0]?.asOf);
		const run = runFor(sel);
		// Your squads: for the running cycle the engine's picks; for a closed one, what you actually used.
		const picker = squadPicker(locals.profileId, game, latest);
		const live = !sel.closedAt
			? picker.stagesFor(sel.mode, sel.mode === 'shiyu' ? picker.shiyu : picker.assault)
			: [];
		const used = ((
			run?.summary as { challenges?: { boss: string; score: number; agents: string[] }[] } | undefined
		)?.challenges ?? []) as { boss: string; score: number; agents: string[] }[];
		const stages = sel.stages.map((s, i) => {
			const mine = live.find((x) => x.stage === s.stage);
			const past = used.find((u) => u.boss === s.stage);
			const squad = mine?.squad ?? past?.agents ?? null;
			return {
				code: sel.mode === 'shiyu' ? s.stage.replace(/^Stage\s*/i, '') : `B${i + 1}`,
				name: s.enemies.map((e) => e.name).join(', ') || s.stage,
				enemyId: s.enemies.find((e) => e.id)?.id ?? null,
				weak: [...new Set(s.enemies.flatMap((e) => e.weakness))],
				resist: [...new Set(s.enemies.flatMap((e) => e.resistance))],
				squad: squad?.map(nameOf) ?? null,
				squadIds: squad ?? [],
				score: mine?.score ?? null,
				pastScore: past?.score ?? null,
			};
		});
		const endsIn =
			sel.endAt && !sel.closedAt
				? Math.max(0, Math.ceil((Date.parse(sel.endAt) - Date.now()) / 86_400_000))
				: null;
		selected = {
			key: `${sel.mode}:${sel.cycleId}`,
			mode: sel.mode,
			title: `${MODE_NAME[sel.mode] ?? sel.mode} · ${sel.closedAt ? `${day(sel.startAt)} – ${day(sel.endAt)}` : 'current cycle'}`,
			closed: !!sel.closedAt,
			estimate: sel.datesFrom === 'estimate',
			buff: sel.buff,
			endsIn,
			stages,
			// The team builder holds one team: the link opens the first stage's squad (each row links its own).
			teamIds: stages[0]?.squadIds ?? [],
			top: sel.topTeams.map((tm) => ({
				names: tm.members.map(nameOf),
				appearance: tm.appearance,
				stage: tm.stage,
			})),
			usageAsOf: sel.usageAsOf,
		};
	}
	return { title: 'Endgame archive', cycles, selected };
};
