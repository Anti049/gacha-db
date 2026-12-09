// Command line for the worker.
//   bun apps/worker/src/cli.ts sync zzz                       every ZZZ source once, in dependency order
//   bun apps/worker/src/cli.ts sync zzz --only codes,banners   just those kinds
//   bun apps/worker/src/cli.ts sync zzz --skip builds,catalog  everything else (the two slow ones skipped)
//   add --no-icons to skip the icon download
//   uv run python -m sidecar.login_cli | bun apps/worker/src/cli.ts import-hoyolab [--profile 1]
//   bun apps/worker/src/cli.ts import-gacha-log "<signal history URL>" [--profile 1]
import type { RecordKind } from '@gp/core';
import { getDb } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import { seed } from '@gp/db/seed';
import { ADAPTERS } from './adapters';
import { importGachaLog, importHoyolab, parseCookies } from './imports';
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
