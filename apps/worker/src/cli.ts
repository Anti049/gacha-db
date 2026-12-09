// Command line for the worker.
//   bun apps/worker/src/cli.ts sync zzz                       every ZZZ source once, in dependency order
//   bun apps/worker/src/cli.ts sync zzz --only codes,banners   just those kinds
//   bun apps/worker/src/cli.ts sync zzz --skip builds,catalog  everything else (the two slow ones skipped)
//   add --no-icons to skip the icon download
import type { RecordKind } from '@gp/core';
import { getDb } from '@gp/db';
import { migrateDb } from '@gp/db/migrate';
import { ADAPTERS } from './adapters';
import { syncGame } from './sync';

const list = (flag: string) => {
	const i = process.argv.indexOf(flag);
	return i > -1 ? ((process.argv[i + 1] ?? '').split(',').filter(Boolean) as RecordKind[]) : undefined;
};

const [cmd, game] = process.argv.slice(2);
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
