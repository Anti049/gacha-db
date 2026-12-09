// Automation (Phase 9B.9): the control panel for gacha-dailies. Every call goes from this server to the
// orchestrator with DAILIES_TOKEN; the browser never talks to gacha-dailies. Admin only (hooks + each action).
import { getDb, t } from '@gp/db';
import {
	DAILIES_GAMES,
	DailiesClient,
	type DailiesConfig,
	DailiesError,
	type DailiesPrefs,
	DEFAULT_DAILIES_PREFS,
	dailiesConfigured,
} from '@gp/server';
import { fail } from '@sveltejs/kit';
import { desc, eq, inArray } from 'drizzle-orm';
import { requireAdmin } from '#lib/server/admin.ts';
import { runJob } from '#lib/server/worker.ts';
import type { Actions, PageServerLoad } from './$types';

const state = <T>(key: string) =>
	getDb().select().from(t.appSettings).where(eq(t.appSettings.key, key)).get()?.value as T | undefined;

/** Run history from our own tables (kept from webhooks and the poll), newest first. */
function history() {
	const db = getDb();
	const runs = db.select().from(t.automationRuns).orderBy(desc(t.automationRuns.startedAt)).limit(20).all();
	const games = runs.length
		? db
				.select()
				.from(t.automationGameResults)
				.where(
					inArray(
						t.automationGameResults.runId,
						runs.map((r) => r.id),
					),
				)
				.all()
		: [];
	return runs.map((r) => ({ ...r, games: games.filter((g) => g.runId === r.id) }));
}

export const load: PageServerLoad = async ({ locals }) => {
	requireAdmin(locals.user);
	const base = {
		title: 'Automation · Admin',
		games: DAILIES_GAMES,
		history: history(),
		afterMaintenance:
			state<{ game: string; at: string; version: string }>('dailies.afterMaintenance') ?? null,
		// The Schedule card's switches, honoured by the worker.
		prefs: { ...DEFAULT_DAILIES_PREFS, ...(state<Partial<DailiesPrefs>>('dailies.prefs') ?? {}) },
		backend: process.env.DAILIES_URL ? new URL(process.env.DAILIES_URL).host : null,
	};
	if (!dailiesConfigured())
		return { ...base, configured: false as const, error: null, status: null, config: null };
	const client = new DailiesClient();
	try {
		const [status, config] = await Promise.all([client.status(), client.config()]);
		return { ...base, configured: true as const, error: null, status, config };
	} catch (e) {
		// The page still shows history and what the planner last knew while the orchestrator is down.
		const last = state<{ vm: string; at: string }>('dailies.status');
		return {
			...base,
			configured: true as const,
			error: e instanceof Error ? e.message : String(e),
			status: null,
			config: null,
			lastKnown: last ?? null,
		};
	}
};

/** Runs one orchestrator call for an admin, turning its errors into a form message. */
async function call(user: App.Locals['user'], fn: (c: DailiesClient) => Promise<unknown>) {
	requireAdmin(user);
	try {
		await fn(new DailiesClient());
		// Refresh our copy right away instead of waiting for the next 5-minute poll.
		void runJob('dailies-poll');
		return { ok: true };
	} catch (e) {
		return fail(e instanceof DailiesError ? (e.status >= 500 ? 502 : e.status) : 500, {
			error: e instanceof Error ? e.message : String(e),
		});
	}
}

const isGame = (g: string) => DAILIES_GAMES.some((x) => x.id === g);

export const actions: Actions = {
	vm: async ({ request, locals }) => {
		const action = String((await request.formData()).get('action'));
		if (!['start', 'stop', 'force-stop'].includes(action)) return fail(400, { error: 'Unknown VM action' });
		return call(locals.user, (c) => c.vm(action as 'start' | 'stop' | 'force-stop'));
	},
	run: async ({ request, locals }) => {
		const game = String((await request.formData()).get('game') ?? '');
		if (game && !isGame(game)) return fail(400, { error: 'Unknown game' });
		// The stamina targets are set from the farming plan before a run the planner starts (9B.7).
		await runJob('dailies-targets', true);
		const p = { ...DEFAULT_DAILIES_PREFS, ...(state<Partial<DailiesPrefs>>('dailies.prefs') ?? {}) };
		return call(locals.user, (c) =>
			c.startRun({
				games: game ? [game] : [],
				trigger: 'planner',
				...(p.inventory ? { tasks: { inventory: true } } : {}),
			}),
		);
	},
	stop: async ({ locals }) => call(locals.user, (c) => c.stopRun()),
	pause: async ({ request, locals }) => {
		const until = String((await request.formData()).get('until') ?? '');
		const at = Date.parse(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(until) ? `${until}:00Z` : until);
		if (!Number.isFinite(at) || at <= Date.now()) return fail(400, { error: 'Pick a time in the future' });
		return call(locals.user, (c) => c.pause(new Date(at).toISOString()));
	},
	resume: async ({ locals }) => call(locals.user, (c) => c.resume()),
	/** "Don't run after maintenance": forget the pending update-then-run. */
	skipAfter: async ({ locals }) => {
		requireAdmin(locals.user);
		getDb().delete(t.appSettings).where(eq(t.appSettings.key, 'dailies.afterMaintenance')).run();
		return { ok: true };
	},
	/** One game's enabled flag and tasks, saved straight away from its row. */
	game: async ({ request, locals }) => {
		requireAdmin(locals.user);
		const f = await request.formData();
		const id = String(f.get('game'));
		const client = new DailiesClient();
		try {
			const c = await client.config();
			const g = c.games[id];
			if (!g) return fail(404, { error: 'Unknown game' });
			c.games[id] = {
				...g,
				enabled: f.get('enabled') === 'on',
				tasks: Object.fromEntries(Object.keys(g.tasks).map((task) => [task, f.get(`task.${task}`) === 'on'])),
			};
			await client.saveConfig(c);
			return { ok: true };
		} catch (e) {
			return fail(502, { error: e instanceof Error ? e.message : String(e) });
		}
	},
	/** Schedule, per-game enabled flags, task toggles and timeouts, written back with PUT /config. */
	config: async ({ request, locals }) => {
		requireAdmin(locals.user);
		const f = await request.formData();
		const client = new DailiesClient();
		let current: DailiesConfig;
		try {
			current = await client.config();
		} catch (e) {
			return fail(502, { error: e instanceof Error ? e.message : String(e) });
		}
		const runAt = String(f.get('runAt') ?? current.runAt);
		if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(runAt)) return fail(400, { error: 'Run time is HH:MM' });
		const retries = Number(f.get('retries') ?? current.retries);
		// One force-off timeout for every game (the mockup's single setting).
		const allTimeout = Number(f.get('timeoutMin'));
		const p: DailiesPrefs = {
			targets: f.get('targets') === 'on',
			guard: f.get('guard') === 'on',
			inventory: f.get('inventory') === 'on',
		};
		getDb()
			.insert(t.appSettings)
			.values({ key: 'dailies.prefs', value: p, updatedAt: new Date().toISOString() })
			.onConflictDoUpdate({
				target: t.appSettings.key,
				set: { value: p, updatedAt: new Date().toISOString() },
			})
			.run();
		const next: DailiesConfig = {
			runAt,
			retries: Number.isInteger(retries) && retries >= 0 && retries <= 5 ? retries : current.retries,
			games: Object.fromEntries(
				Object.entries(current.games).map(([id, g]) => {
					const timeout = Number(f.get(`${id}.timeoutMin`) ?? allTimeout);
					return [
						id,
						{
							enabled: f.has(`${id}.enabled`) ? f.get(`${id}.enabled`) === 'on' : g.enabled,
							timeoutMin:
								Number.isInteger(timeout) && timeout >= 5 && timeout <= 240 ? timeout : g.timeoutMin,
							// The Schedule form leaves tasks alone (each game row saves its own tasks).
							tasks: g.tasks,
						},
					];
				}),
			),
		};
		return call(locals.user, (c) => c.saveConfig(next));
	},
};
