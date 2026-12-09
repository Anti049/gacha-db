// gacha-dailies in the worker (Phase 9B): webhooks and the 5-minute status poll keep automation_runs and
// automation_game_results current; state changes become domain events (alerts, the Today page). The guard
// pauses scheduled runs over a game's maintenance window and starts an update-then-run after it; the
// target job points each tool's stamina at the farming plan's top activity.
import { gunzipSync } from 'node:zlib';
import { parsePost } from '@gp/adapter-zzz';
import { type Db, t } from '@gp/db';
import {
	DAILIES_GAMES,
	DailiesClient,
	type DailiesGameResult,
	type DailiesPrefs,
	type DailiesRun,
	type DailiesWebhook,
	DEFAULT_DAILIES_PREFS,
	dailiesConfigured,
	goalsPlan,
} from '@gp/server';
import { and, desc, eq } from 'drizzle-orm';
import { adminProfiles } from './alerts/notifier';
import { log } from './log';
import { emit } from './store';

const nowIso = () => new Date().toISOString();

// ── Small key/value state in app_settings ──

function getState<T>(db: Db, key: string): T | undefined {
	return db.select().from(t.appSettings).where(eq(t.appSettings.key, key)).get()?.value as T | undefined;
}
function setState(db: Db, key: string, value: unknown) {
	if (value === undefined) {
		db.delete(t.appSettings).where(eq(t.appSettings.key, key)).run();
		return;
	}
	db.insert(t.appSettings)
		.values({ key, value, updatedAt: nowIso() })
		.onConflictDoUpdate({ target: t.appSettings.key, set: { value, updatedAt: nowIso() } })
		.run();
}

/** The Automation page's switches, with defaults for a fresh install. */
export const prefs = (db: Db): DailiesPrefs => ({
	...DEFAULT_DAILIES_PREFS,
	...(getState<Partial<DailiesPrefs>>(db, 'dailies.prefs') ?? {}),
});

// ── Storing runs: each function reports transitions, so webhooks and polls emit an event only once ──

/** Inserts or updates a run; true when it just became finished (a transition the poll or a webhook saw). */
export function upsertRun(
	db: Db,
	r: Pick<DailiesRun, 'id' | 'startedAt' | 'finishedAt' | 'result' | 'trigger' | 'error'>,
): boolean {
	const prev = db.select().from(t.automationRuns).where(eq(t.automationRuns.id, r.id)).get();
	const row = {
		startedAt: r.startedAt,
		finishedAt: r.finishedAt,
		result: r.result,
		trigger: r.trigger,
		error: r.error,
	};
	db.insert(t.automationRuns)
		.values({ id: r.id, ...row })
		.onConflictDoUpdate({ target: t.automationRuns.id, set: row })
		.run();
	return r.result !== 'running' && (!prev || prev.result === 'running');
}

/** Inserts or updates one game's result; true when it just became failed. */
export function upsertGame(db: Db, runId: string, g: DailiesGameResult): boolean {
	const prev = db
		.select()
		.from(t.automationGameResults)
		.where(and(eq(t.automationGameResults.runId, runId), eq(t.automationGameResults.game, g.game)))
		.get();
	const row = {
		result: g.result,
		durationS: g.durationS,
		error: g.error,
		screenshots: g.screenshots,
		finishedAt: g.result === 'running' ? null : nowIso(),
	};
	db.insert(t.automationGameResults)
		.values({ runId, game: g.game, ...row })
		.onConflictDoUpdate({ target: [t.automationGameResults.runId, t.automationGameResults.game], set: row })
		.run();
	return g.result === 'failed' && prev?.result !== 'failed';
}

const gamesOf = (db: Db, runId: string) =>
	db.select().from(t.automationGameResults).where(eq(t.automationGameResults.runId, runId)).all();

function emitFailed(db: Db, runId: string, g: { game: string; error: string | null; screenshots: string[] }) {
	emit(db, 'dailies.game.failed', { runId, game: g.game, error: g.error, screenshots: g.screenshots });
}
function emitFinished(db: Db, runId: string) {
	const run = db.select().from(t.automationRuns).where(eq(t.automationRuns.id, runId)).get();
	if (!run) return;
	emit(db, 'dailies.run.finished', {
		runId,
		result: run.result,
		error: run.error,
		games: gamesOf(db, runId).map((g) => ({ game: g.game, result: g.result, durationS: g.durationS })),
	});
}

// ── Webhooks (verified by the HTTP server before they reach here) ──

export function handleWebhook(db: Db, e: DailiesWebhook) {
	const runId = e.runId ?? '';
	switch (e.type) {
		case 'run.started':
			upsertRun(db, {
				id: runId,
				startedAt: e.at,
				finishedAt: null,
				result: 'running',
				trigger: e.trigger ?? 'schedule',
				error: null,
			});
			break;
		case 'game.finished':
		case 'game.failed': {
			if (!db.select().from(t.automationRuns).where(eq(t.automationRuns.id, runId)).get())
				upsertRun(db, {
					id: runId,
					startedAt: e.at,
					finishedAt: null,
					result: 'running',
					trigger: e.trigger ?? 'schedule',
					error: null,
				});
			const g: DailiesGameResult = {
				game: e.game ?? '?',
				result: e.type === 'game.failed' ? 'failed' : ((e.result as DailiesGameResult['result']) ?? 'ok'),
				durationS: e.durationS ?? null,
				error: e.error ?? null,
				screenshots: (e.screenshots ?? []).filter((s) => /^[\w.-]{1,120}\.png$/.test(s)),
			};
			if (upsertGame(db, runId, g)) emitFailed(db, runId, g);
			break;
		}
		case 'run.finished': {
			const prev = db.select().from(t.automationRuns).where(eq(t.automationRuns.id, runId)).get();
			const finished = upsertRun(db, {
				id: runId,
				startedAt: prev?.startedAt ?? e.at,
				finishedAt: e.at,
				result: (e.result as DailiesRun['result']) ?? 'ok',
				trigger: prev?.trigger ?? e.trigger ?? 'schedule',
				error: e.error ?? null,
			});
			if (finished) emitFinished(db, runId);
			break;
		}
		case 'vm.state': {
			const prev = getState<{ vm: string }>(db, 'dailies.vm');
			setState(db, 'dailies.vm', { vm: e.vm ?? 'unknown', at: e.at });
			if (prev?.vm !== e.vm) emit(db, 'dailies.vm.state', { vm: e.vm ?? 'unknown' });
			break;
		}
		case 'inventory.captured':
			setState(db, 'dailies.inventory', {
				runId,
				game: e.game ?? 'zzz',
				screenshots: e.screenshots ?? [],
				at: e.at,
			});
			break;
	}
}

// ── The poll (every 5 minutes): the source of truth when a webhook was missed ──

/** Extra minutes past the summed game timeouts before a run counts as stuck. */
const OVERDUE_GRACE_MIN = 20;

export async function pollJob(db: Db, given?: DailiesClient) {
	if (!given && !dailiesConfigured()) return { skipped: 'gacha-dailies is not configured' };
	const client = given ?? new DailiesClient();
	const status = await client.status();
	setState(db, 'dailies.status', { ...status, at: nowIso() });
	const prevVm = getState<{ vm: string }>(db, 'dailies.vm');
	if (prevVm?.vm !== status.vm) {
		setState(db, 'dailies.vm', { vm: status.vm, at: nowIso() });
		emit(db, 'dailies.vm.state', { vm: status.vm });
	}
	let finished = 0;
	let failed = 0;
	for (const run of await client.runs(10)) {
		for (const g of run.games) {
			if (!upsertGame(db, run.id, g)) continue;
			failed++;
			emitFailed(db, run.id, g);
		}
		if (upsertRun(db, run)) {
			finished++;
			emitFinished(db, run.id);
		}
	}
	// A run still going after every game's timeout (plus grace) is stuck: one alert per run.
	if (status.current) {
		const cfg = await client.config().catch(() => null);
		const minutes = cfg
			? Object.values(cfg.games)
					.filter((g) => g.enabled)
					.reduce((s, g) => s + g.timeoutMin, 0)
			: 180;
		const ageMin = (Date.now() - Date.parse(status.current.startedAt)) / 60_000;
		if (
			ageMin > minutes + OVERDUE_GRACE_MIN &&
			getState<string>(db, 'dailies.overdueRun') !== status.current.id
		) {
			setState(db, 'dailies.overdueRun', status.current.id);
			emit(db, 'dailies.run.overdue', {
				runId: status.current.id,
				startedAt: status.current.startedAt,
				minutes: Math.round(ageMin),
				game: status.current.game,
				step: status.current.step,
			});
		}
	}
	const after = await afterMaintenance(db, client, Boolean(status.current));
	return { vm: status.vm, finished, failed, ...(after ? { afterMaintenance: after } : {}) };
}

// ── Patch-aware scheduling (9B.6) ──

interface Pending {
	game: string;
	at: string;
	version: string;
}

/** Hours of maintenance a notice states ("It will take about five hours"), else 5. */
export function maintenanceHours(text: string): number {
	const words: Record<string, number> = {
		one: 1,
		two: 2,
		three: 3,
		four: 4,
		five: 5,
		six: 6,
		seven: 7,
		eight: 8,
	};
	const m = text.match(
		/take (?:about|approximately|around)?\s*(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight) hours?/i,
	);
	if (!m?.[1]) return 5;
	return Number(m[1]) || words[m[1].toLowerCase()] || 5;
}

/** The version notice's text from the stored HoYoLAB snapshot (no new request), or ''. */
function versionNoticeText(db: Db, game: string, version: string): string {
	const a = db
		.select()
		.from(t.announcements)
		.where(and(eq(t.announcements.game, game), eq(t.announcements.kind, 'version')))
		.orderBy(desc(t.announcements.postedAt))
		.all()
		.find((x) => x.subject.includes(version));
	if (!a) return '';
	const snap = db
		.select()
		.from(t.snapshots)
		.where(and(eq(t.snapshots.source, 'hoyolab-news'), eq(t.snapshots.key, `post:${a.postId.split(':')[0]}`)))
		.orderBy(desc(t.snapshots.fetchedAt))
		.get();
	try {
		return snap ? parsePost(gunzipSync(snap.body as Uint8Array).toString('utf8')).text : '';
	} catch {
		return '';
	}
}

/**
 * The dailies-guard subscriber's work for a version.update: pause scheduled runs until the maintenance
 * window ends, and remember to start an update-then-run for that game afterwards. Past windows do nothing.
 */
export async function guardVersion(
	db: Db,
	payload: { game?: string; version?: string; updateAt?: string },
	client = new DailiesClient(),
	now = Date.now(),
) {
	if (!payload.updateAt || !payload.version) return null;
	if (!prefs(db).guard) return null;
	const game = payload.game ?? 'zzz';
	const start = Date.parse(payload.updateAt);
	const end = new Date(start + maintenanceHours(versionNoticeText(db, game, payload.version)) * 3_600_000);
	if (end.getTime() <= now) return null;
	await client.pause(end.toISOString());
	const pending: Pending = { game, at: end.toISOString(), version: payload.version };
	setState(db, 'dailies.afterMaintenance', pending);
	log({ msg: 'dailies paused for maintenance', ...pending });
	return pending;
}

/** After the window: one run of that game alone, with the launcher update first. */
async function afterMaintenance(db: Db, client: DailiesClient, busy: boolean) {
	const p = getState<Pending>(db, 'dailies.afterMaintenance');
	if (!p || Date.parse(p.at) > Date.now() || busy) return null;
	const { id } = await client.startRun({
		games: [p.game],
		tasks: { update: true },
		trigger: 'after-maintenance',
	});
	setState(db, 'dailies.afterMaintenance', undefined);
	return { runId: id, game: p.game };
}

// ── Stamina targets from the farming plan (9B.7) ──

/** The profile whose goals steer the VM: DAILIES_PROFILE_ID, else the first admin's first profile. */
export function dailiesProfile(db: Db): number | null {
	const fromEnv = Number(process.env.DAILIES_PROFILE_ID);
	if (fromEnv) return fromEnv;
	return adminProfiles(db)[0] ?? null;
}

export async function targetsJob(db: Db, given?: DailiesClient) {
	if (!given && !dailiesConfigured()) return { skipped: 'gacha-dailies is not configured' };
	const client = given ?? new DailiesClient();
	if (!prefs(db).targets) return { skipped: 'stamina targets are off' };
	const profileId = dailiesProfile(db);
	if (!profileId) return { skipped: 'no profile' };
	const set: { tool: string; activity: string }[] = [];
	// Only games the planner has goals for; today that is ZZZ (more games arrive in Phase 10).
	for (const g of DAILIES_GAMES.filter((x) => x.id === 'zzz')) {
		const top = goalsPlan(db, profileId, g.id).plan.activities[0];
		if (!top) continue;
		await client.setTarget(g.tool, {
			game: g.id,
			activity: top.activity,
			material: top.items[0]?.name ?? '',
			runs: top.runs,
		});
		set.push({ tool: g.tool, activity: top.activity });
	}
	return { profileId, set };
}

// ── Inventory capture (9B.8, experiment) ──

/** "Material name ... 123" lines from OCR text, matched against known material names. */
export function countsFromOcr(text: string, names: string[]): Map<string, number> {
	const out = new Map<string, number>();
	const lines = text
		.split('\n')
		.map((l) => l.trim())
		.filter(Boolean);
	for (const name of names) {
		const key = name.toLowerCase();
		const i = lines.findIndex((l) => l.toLowerCase().includes(key));
		if (i < 0) continue;
		// The count is on the same line after the name, or alone on the next line ("x123" or "123").
		const rest = `${lines[i]?.slice(lines[i].toLowerCase().indexOf(key) + key.length) ?? ''} ${lines[i + 1] ?? ''}`;
		const m = rest.match(/(?:^|\s)[x×]?\s*([\d,]{1,7})(?:\s|$)/);
		if (m?.[1]) out.set(name, Number(m[1].replace(/,/g, '')));
	}
	return out;
}

/** OCRs captured inventory screenshots into proposals for the Goals page (needs tesseract). */
export async function inventoryJob(
	db: Db,
	client = new DailiesClient(),
	ocr: (png: Uint8Array) => Promise<string> = tesseractText,
) {
	const cap = getState<{ runId: string; game: string; screenshots: string[] }>(db, 'dailies.inventory');
	if (!cap?.screenshots.length) return { skipped: 'nothing captured' };
	const profileId = dailiesProfile(db);
	if (!profileId) return { skipped: 'no profile' };
	const names = db
		.select({ name: t.materials.name })
		.from(t.materials)
		.where(eq(t.materials.game, cap.game))
		.all()
		.map((m) => m.name);
	// Proposals from an earlier capture that nobody confirmed are replaced by the newer reading.
	db.delete(t.inventoryProposals)
		.where(
			and(
				eq(t.inventoryProposals.profileId, profileId),
				eq(t.inventoryProposals.game, cap.game),
				eq(t.inventoryProposals.status, 'proposed'),
			),
		)
		.run();
	let proposed = 0;
	for (const shot of cap.screenshots) {
		const text = await ocr(await client.screenshot(cap.runId, shot));
		for (const [materialId, count] of countsFromOcr(text, names)) {
			db.insert(t.inventoryProposals)
				.values({
					profileId,
					game: cap.game,
					materialId,
					count,
					runId: cap.runId,
					screenshot: shot,
					createdAt: nowIso(),
				})
				.run();
			proposed++;
		}
	}
	setState(db, 'dailies.inventory', undefined);
	return { proposed };
}

async function tesseractText(png: Uint8Array): Promise<string> {
	if (!Bun.which('tesseract')) throw new Error('tesseract is not installed');
	const proc = Bun.spawn(['tesseract', 'stdin', 'stdout', '--psm', '6'], {
		stdin: png,
		stdout: 'pipe',
		stderr: 'ignore',
	});
	return new Response(proc.stdout).text();
}
