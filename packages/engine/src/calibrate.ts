// Calibration: fit the score weights to your own endgame results by least squares, keeping each weight
// within ±50% of its default so a small sample cannot invert them. Plain statistics, not AI.
import { aaMet } from './aa';
import type { EngineInput } from './input';
import { triPairs } from './pairs';
import {
	character,
	DEFAULT_WEIGHTS,
	DPS_ROLES,
	ENABLER_ROLES,
	inGuide,
	tierValue,
	usageFor,
	type Weights,
} from './score';

type FitKey =
	| 'tier'
	| 'dps'
	| 'enabler'
	| 'twoAttack'
	| 'crossAnomaly'
	| 'aa'
	| 'metaPerPercent'
	| 'guide'
	| 'pair';
const KEYS: FitKey[] = [
	'tier',
	'dps',
	'enabler',
	'twoAttack',
	'crossAnomaly',
	'aa',
	'metaPerPercent',
	'guide',
	'pair',
];

/** The raw quantities each weight multiplies, for one team (the same terms scoreTeam adds up). */
export function teamFeatures(ids: string[], x: EngineInput): Record<FitKey, number> {
	const m = ids.map((id) => character(x, id));
	const anomaly = m.filter((c) => c.role === 'Anomaly');
	const usage = usageFor(ids, x.usage);
	const crossAnomaly = anomaly.length >= 2 && new Set(anomaly.map((c) => c.attribute)).size > 1;
	return {
		tier: m.reduce((s, c) => s + tierValue(x.tiers.get(c.id)?.tier), 0),
		dps: m.some((c) => DPS_ROLES.includes(c.role)) ? 1 : 0,
		// Same as scoreTeam: cross-attribute Anomaly partners count as coverage.
		enabler: m.some((c) => ENABLER_ROLES.includes(c.role)) || crossAnomaly ? 1 : 0,
		twoAttack: m.filter((c) => c.role === 'Attack').length >= 2 ? 1 : 0,
		crossAnomaly: crossAnomaly ? 1 : 0,
		aa: m.filter((c) => aaMet(c, m)).length,
		metaPerPercent: Math.min(usage, 7.5), // the meta cap (15 points at 2 per %) bounds the feature too
		guide: !usage && inGuide(ids, x.guideTeams) ? 1 : 0,
		// Summed pair strengths, bounded like the score's pair cap (10 points at 6 per full pair).
		pair: Math.min(
			triPairs(ids, x.usage).reduce((s, t) => s + t.p.strength, 0),
			DEFAULT_WEIGHTS.pairCap / DEFAULT_WEIGHTS.pair,
		),
	};
}

/**
 * Least-squares fit of `score ≈ Σ weight × feature`, solved as ridge regression pulled toward the defaults
 * (so features that never vary in your data keep their default), then clamped to ±50% of each default.
 * `results` scores are your in-game scores rescaled to 0–100.
 */
export function calibrate(results: { ids: string[]; score: number }[], x: EngineInput, ridge = 1): Weights {
	if (results.length < 3) return { ...DEFAULT_WEIGHTS };
	const d = KEYS.map((k) => DEFAULT_WEIGHTS[k]);
	const rows = results.map((r) => KEYS.map((k) => teamFeatures(r.ids, x)[k]));
	const n = KEYS.length;
	// Normal equations with a ridge term toward the defaults: (XᵀX + λI) w = Xᵀy + λ d.
	const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? ridge : 0)));
	const b = d.map((v) => v * ridge);
	rows.forEach((f, r) => {
		const y = results[r]?.score ?? 0;
		for (let i = 0; i < n; i++) {
			b[i] = (b[i] ?? 0) + (f[i] ?? 0) * y;
			for (let j = 0; j < n; j++) (A[i] as number[])[j] = (A[i]?.[j] ?? 0) + (f[i] ?? 0) * (f[j] ?? 0);
		}
	});
	const w = solve(A, b);
	const out: Weights = { ...DEFAULT_WEIGHTS };
	KEYS.forEach((k, i) => {
		const def = DEFAULT_WEIGHTS[k];
		const lo = Math.min(def * 0.5, def * 1.5);
		const hi = Math.max(def * 0.5, def * 1.5);
		out[k] = Math.round(Math.min(hi, Math.max(lo, w[i] ?? def)) * 100) / 100;
	});
	return out;
}

/** Gaussian elimination with partial pivoting. */
function solve(A: number[][], b: number[]): number[] {
	const n = b.length;
	const M = A.map((row, i) => [...row, b[i] ?? 0]);
	for (let c = 0; c < n; c++) {
		let p = c;
		for (let r = c + 1; r < n; r++) if (Math.abs(M[r]?.[c] ?? 0) > Math.abs(M[p]?.[c] ?? 0)) p = r;
		[M[c], M[p]] = [M[p] as number[], M[c] as number[]];
		const pivot = M[c]?.[c] ?? 0;
		if (Math.abs(pivot) < 1e-12) continue;
		for (let r = 0; r < n; r++) {
			if (r === c) continue;
			const f = (M[r]?.[c] ?? 0) / pivot;
			for (let k = c; k <= n; k++) (M[r] as number[])[k] = (M[r]?.[k] ?? 0) - f * (M[c]?.[k] ?? 0);
		}
	}
	return M.map((row, i) => (row[n] ?? 0) / (row[i] || 1));
}
