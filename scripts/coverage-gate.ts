// Coverage gate (Phase 11.6): runs a package's tests with lcov coverage and fails when the package's total
// line coverage is below the minimum. Bun's own coverageThreshold applies to every file separately, which
// would fail a package for one thin wrapper (the OCR binary call); the gate is meant for the package total.
//   bun scripts/coverage-gate.ts packages/engine 90
import { readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [dir = '', min = '0'] = process.argv.slice(2);
const cwd = resolve(dir);
const out = join(cwd, 'coverage');
rmSync(out, { recursive: true, force: true });
const run = Bun.spawnSync(
	['bun', 'test', '--coverage', '--coverage-reporter=lcov', `--coverage-dir=${out}`],
	{
		cwd,
		stdout: 'inherit',
		stderr: 'inherit',
	},
);
if (run.exitCode !== 0) process.exit(run.exitCode ?? 1);
// Only the package's own source files count (not its tests or other workspace packages it imports).
let found = 0;
let hit = 0;
let file = '';
for (const line of readFileSync(join(out, 'lcov.info'), 'utf8').split('\n')) {
	if (line.startsWith('SF:')) file = line.slice(3);
	const own = file.startsWith('src/') || file.startsWith(join(cwd, 'src'));
	if (own && line.startsWith('LF:')) found += Number(line.slice(3));
	if (own && line.startsWith('LH:')) hit += Number(line.slice(3));
}
rmSync(out, { recursive: true, force: true });
const pct = found ? (hit * 100) / found : 0;
console.log(`${dir}: ${pct.toFixed(1)}% of ${found} lines covered (minimum ${min}%)`);
if (pct < Number(min)) process.exit(1);
