// Command line for the worker.
//   bun apps/worker/src/cli.ts sync zzz                       every ZZZ source once, in dependency order
//   bun apps/worker/src/cli.ts sync zzz --only codes,banners   just those kinds
//   bun apps/worker/src/cli.ts sync zzz --skip builds,catalog  everything else (the two slow ones skipped)
//   add --no-icons to skip the icon download
//   uv run python -m sidecar.login_cli | bun apps/worker/src/cli.ts import-hoyolab [--profile 1]
//   bun apps/worker/src/cli.ts import-gacha-log "<signal history URL>" [--profile 1]
//   bun apps/worker/src/cli.ts teams [--projected] [--profile 1]     top 10 teams with order and score parts
//   bun apps/worker/src/cli.ts aa-unparsed                            agents whose Additional Ability text no pattern reads
//   bun apps/worker/src/cli.ts aa-set <id> '{"roles":["Stun"]}'       hand-written condition for one agent
//   bun apps/worker/src/cli.ts pity <agent|weapon> <n> <true|false>   override current pity (until the Pulls page)
//   APP_SECRET_NEW=… bun apps/worker/src/cli.ts rotate-secret      re-seal every secret under the new key
//   bun apps/worker/src/cli.ts replay <eventId>                       run the notifier on one stored event (dedupe applies)
//   bun apps/worker/src/cli.ts renormalise <source> [--game zzz] [--at 2026-12-01]
//                                       re-read a source's stored raw responses with today's parser (13.3)
//   bun apps/worker/src/cli.ts backup                                 a backup now, in data/backups
//   bun apps/worker/src/cli.ts restore <backup.sqlite> [--force]      put a backup in place (stack stopped; 13.1)
import type { RecordKind } from '@gp/core';
import { getDb, t } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import { seed } from '@gp/db/seed';
import { allTeams } from '@gp/engine';
import { ADAPTERS, buildInput } from '@gp/server';
import { importGachaLog, importHoyolab, parseCookies } from '@gp/sidecar';
import { eq } from 'drizzle-orm';
import { deliver, route } from './alerts/notifier';
import { rotateSecret } from './rotate';
import { syncGame } from './sync';

const list = (flag: string) => {
	const i = process.argv.indexOf(flag);
	return i > -1 ? ((process.argv[i + 1] ?? '').split(',').filter(Boolean) as RecordKind[]) : undefined;
};

const [cmd, game] = process.argv.slice(2);

/** The profile to import into: --profile N, else the first profile (created by the seed if none exists). */
function profileId(db: ReturnType<typeof getDb>) {
	const i = process.argv.indexOf('--profile');
	if (i > -1) return Number(process.argv[i + 1]);
	return seed(db, process.env.USER ?? 'Me');
}

if (cmd === 'import-hoyolab' || cmd === 'import-gacha-log') {
	const db = getDb();
	migrateDb(db);
	try {
		if (cmd === 'import-hoyolab') {
			// Cookies come on stdin so they never appear in shell history or the process list.
			const linked = await importHoyolab(db, profileId(db), parseCookies(await Bun.stdin.text()));
			console.log(
				linked.length
					? linked.map((l) => `linked ${l.game} ${l.uid} (${l.nickname})`).join('\n')
					: 'no supported game accounts on this login',
			);
		} else {
			const url = game ?? '';
			const r = await importGachaLog(db, profileId(db), url);
			console.log(`read ${r.read} pulls, ${r.added} new`);
		}
		process.exit(0);
	} catch (e) {
		// Only the error code and message: never the cookies.
		console.error(e instanceof Error ? e.message : String(e));
		process.exit(1);
	}
}

// `job <name> [key=value …]`: runs one worker job now (wiki, articles, search, guides-ai, …) and prints
// what it did. Same code the scheduler runs, so it is the quickest way to fill a fresh install.
if (cmd === 'job') {
	const { jobs } = await import('./jobs');
	const db = getDb();
	migrateDb(db);
	const job = jobs.find((j) => j.name === game);
	if (!job) {
		console.error(`Unknown job "${game}". Jobs: ${jobs.map((j) => j.name).join(', ')}`);
		process.exit(1);
	}
	const params = Object.fromEntries(process.argv.slice(4).map((a) => a.split('=') as [string, string]));
	console.log(JSON.stringify(await job.run(db, params), null, 2));
	process.exit(0);
}

// restore runs before anything opens the database: the file is about to be replaced.
if (cmd === 'restore') {
	const { restoreDb, workerRunning } = await import('./maintenance');
	try {
		const { replaced } = restoreDb(game ?? '', {
			force: process.argv.includes('--force'),
			inUse: await workerRunning(),
		});
		console.log(`Restored ${game}.${replaced ? ` The database it replaced is kept as ${replaced}.` : ''}`);
		console.log('Start the stack again: the worker runs any newer migrations and catches up missed jobs.');
		process.exit(0);
	} catch (e) {
		console.error(e instanceof Error ? e.message : String(e));
		process.exit(1);
	}
}

if (cmd === 'backup') {
	const { backupDb } = await import('./maintenance');
	console.log(`Wrote ${backupDb(getDb())}`);
	process.exit(0);
}

if (cmd === 'renormalise') {
	const { renormalise } = await import('./sync');
	const db = getDb();
	migrateDb(db);
	const flag = (f: string) => {
		const i = process.argv.indexOf(f);
		return i > -1 ? process.argv[i + 1] : undefined;
	};
	const adapter = ADAPTERS[flag('--game') ?? 'zzz'];
	const at = flag('--at') ? new Date(flag('--at') as string) : new Date();
	if (!adapter || !game || Number.isNaN(at.getTime())) {
		console.log('usage: bun apps/worker/src/cli.ts renormalise <source id> [--game zzz] [--at YYYY-MM-DD]');
		process.exit(1);
	}
	const { runs, skipped } = renormalise(db, adapter, game, at);
	if (!runs.length && !skipped.length) console.log(`No source "${game}" in ${adapter.game}.`);
	for (const r of runs)
		console.log(
			r.ok
				? `${r.kind.padEnd(13)} ${r.count} records, ${r.changed} changed, ${r.events} events${r.warnings.length ? `, ${r.warnings.length} warnings` : ''}`
				: `${r.kind.padEnd(13)} FAILED: ${r.error}`,
		);
	for (const s of skipped) console.log(`skipped ${s}`);
	process.exit(runs.some((r) => !r.ok) ? 1 : 0);
}

if (cmd === 'rotate-secret') {
	const db = getDb();
	migrateDb(db);
	const { APP_SECRET, APP_SECRET_NEW } = process.env;
	if (!APP_SECRET || !APP_SECRET_NEW) {
		console.log('Set APP_SECRET (current) and APP_SECRET_NEW (new, from `openssl rand -base64 32`).');
		process.exit(1);
	}
	const r = await rotateSecret(db, APP_SECRET, APP_SECRET_NEW);
	console.log(`Re-sealed ${r.accounts} accounts and ${r.profiles} profiles' alert settings.`);
	console.log(
		'Now set APP_SECRET to the new value in .env, remove APP_SECRET_NEW, and restart web and worker.',
	);
	process.exit(0);
}

if (cmd === 'replay') {
	const db = getDb();
	migrateDb(db);
	const row = db
		.select()
		.from(t.domainEvents)
		.where(eq(t.domainEvents.id, Number(game)))
		.get();
	if (!row) {
		console.log(`No event ${game}`);
		process.exit(1);
	}
	const routed = route(db, {
		id: row.id,
		type: row.type,
		payload: row.payload as Record<string, unknown>,
		createdAt: row.createdAt,
	});
	if (!routed.length) console.log(`${row.type}: no profile wants an alert for this event`);
	for (const r of routed)
		console.log(
			`profile ${r.profileId} · ${r.alert.title} → ${(await deliver(db, r)).join(', ') || 'nothing sent (already sent, or no channel configured)'}`,
		);
	process.exit(0);
}

if (cmd === 'teams' || cmd === 'aa-unparsed' || cmd === 'aa-set' || cmd === 'pity') {
	const db = getDb();
	migrateDb(db);
	const pid = profileId(db);
	if (cmd === 'teams') {
		const x = buildInput(db, pid);
		const name = (id: string) => x.characters.find((c) => c.id === id)?.name ?? id;
		const teams = allTeams(x, process.argv.includes('--projected') ? 'projected' : 'owned').slice(0, 10);
		if (!teams.length)
			console.log('No teams yet: sync the roster (Phase 4) or add agents to the roster table.');
		for (const tm of teams) {
			console.log(
				`\n${tm.total}  ${tm.ids.map(name).join(' · ')}${tm.lead ? `   (LEAD: ${tm.lead.why})` : ''}${tm.projected ? '   [projected]' : ''}`,
			);
			for (const p of tm.parts) console.log(`      ${p.pts > 0 ? '+' : ''}${p.pts}  ${p.label}`);
		}
	} else if (cmd === 'aa-unparsed') {
		const x = buildInput(db, pid);
		const rows = db.select().from(t.characters).where(eq(t.characters.game, 'zzz')).all();
		for (const c of x.characters.filter((ch) => ch.aa.unparsed))
			console.log(
				`${c.id}  ${c.name}: ${rows.find((r) => r.id === c.id)?.kit?.additionalAbility?.split('\n')[0] ?? '(no text yet)'}`,
			);
	} else if (cmd === 'aa-set') {
		const [, , , id, json] = process.argv;
		const condition = JSON.parse(json ?? '{}');
		db.insert(t.aaOverrides)
			.values({ game: 'zzz', characterId: id ?? '', condition })
			.onConflictDoUpdate({ target: [t.aaOverrides.game, t.aaOverrides.characterId], set: { condition } })
			.run();
		console.log(`set ${id}: ${JSON.stringify(condition)}`);
	} else {
		const [, , , channel, n, g] = process.argv;
		const profile = db.select().from(t.profiles).where(eq(t.profiles.id, pid)).get();
		const settings = { ...((profile?.settings ?? {}) as Record<string, unknown>) };
		settings.pity = {
			...((settings.pity as object) ?? {}),
			[channel ?? 'agent']: { pity: Number(n), guaranteed: g === 'true' },
		};
		db.update(t.profiles).set({ settings }).where(eq(t.profiles.id, pid)).run();
		console.log(`${channel} pity set to ${n}${g === 'true' ? ', next S rank guaranteed' : ''}`);
	}
	process.exit(0);
}

if (cmd !== 'sync' || !game || !ADAPTERS[game]) {
	console.log(
		`usage: bun apps/worker/src/cli.ts sync <${Object.keys(ADAPTERS).join('|')}> [--only kinds] [--skip kinds] [--no-icons]`,
	);
	process.exit(1);
}
const db = getDb();
migrateDb(db);
const started = Date.now();
const only = list('--only');
const skip = list('--skip');
const runs = await syncGame(db, ADAPTERS[game] as NonNullable<(typeof ADAPTERS)[string]>, {
	...(only ? { only } : {}),
	...(skip ? { skip } : {}),
	icons: !process.argv.includes('--no-icons'),
	log: (l) => console.log(l),
});
const failed = runs.filter((r) => !r.ok);
const warnings = runs.flatMap((r) => r.warnings);
console.log(
	`\n${runs.length} source runs in ${((Date.now() - started) / 1000).toFixed(0)}s, ${failed.length} failed, ${warnings.length} warnings`,
);
if (warnings.length) console.log(`warnings:\n  ${warnings.join('\n  ')}`);
process.exit(failed.length ? 1 : 0);
