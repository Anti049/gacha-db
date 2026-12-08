[← Phase 4 — HoYoLAB sidecar (sign-in, roster, check-in, codes)](06-phase-4-hoyolab-sidecar.md) · [Contents](README.md) · [Phase 6 — Web app (SvelteKit 3, themed per game) →](08-phase-6-web-app.md)

# Phase 5 — The engine (teams, odds, plans, farming)

**On this page:** [5.1 Inputs](#51-inputs) · [5.2 Additional Ability conditions](#52-additional-ability-conditions) · [5.3 Team score](#53-team-score) · [5.4 Agent order](#54-agent-order) · [5.5 Every synergistic team](#55-every-synergistic-team) · [5.6 Teams for an endgame mode](#56-teams-for-an-endgame-mode) · [5.7 Pull priority and free S-rank pick](#57-pull-priority-and-free-s-rank-pick) · [5.8 Pull odds](#58-pull-odds) · [5.9 Income and the plan simulator](#59-income-and-the-plan-simulator) · [5.10 Farming planner](#510-farming-planner) · [5.11 Calibration](#511-calibration) · [5.12 Wire it into the worker](#512-wire-it-into-the-worker) · [5.13 Build score](#513-build-score) · [Done when](#done-when)

Phase 5 writes `@gp/engine`: pure TypeScript functions that turn the data from Phases 1–4 into team lists, pull priorities, free-pick advice, odds, plans and farming routes. Nothing in it does I/O, so every function is unit-tested with plain objects. The worker runs it and caches the results; the UI in [Phase 6](08-phase-6-web-app.md) only reads the cache.

## 5.1 Inputs

```ts
// Everything the engine needs, assembled by the worker from the database in one place (engine-input.ts).
export interface EngineInput {
	game: GameId;
	characters: Character[]; // with kit.additionalAbility text
	owned: Map<string, { rank: number; level: number; weaponId?: string }>; // from roster
	projected: Set<string>; // wishlist planned=true, not yet owned
	tiers: Map<string, { tier: string; role: string }>;
	usage: UsageRow[]; // team_usage for the current cycle
	guideTeams: string[][]; // zzz-build best teams
	rules: PairRule[]; // status = 'approved' only
	pity: GameAdapter['pity'];
}
```

## 5.2 Additional Ability conditions

ZZZ agents unlock their Additional Ability when a teammate meets a condition. The text comes from HoYoWiki ([2.6](04-phase-2-sync-pipeline-and-the-zzz.md#26-source-hoyowiki-faction-additional-ability-kit-text)); `parseAA(text)` turns it into a structured condition with a small set of patterns, each with a test using a real agent's text:

| Text says the teammate must… | Parsed as |
| --- | --- |
| be a \[Specialty\] character | `{ role: 'Stun' }` (one or more roles) |
| share the same Attribute | `{ sameAttribute: true }` |
| share the same Faction | `{ sameFaction: true }` |
| be \[Attribute\] | `{ attribute: 'Ice' }` |
| any of the above, joined by “or” | `{ anyOf: […] }` |

Text that matches no pattern is stored as `{ unparsed: true }`, counted as “not met”, and listed by cli.ts aa-unparsed. Add a structured condition by hand with cli.ts aa-set \<id> '\<json>' for now; [Phase 6](08-phase-6-web-app.md) puts the same list on a page and [Phase 9](11-phase-9-ai-assist.md) adds AI proposals.

`aaMet(member, team)` returns true when any other member satisfies the condition.

## 5.3 Team score

The score is a sum of named parts so the UI can show why a team scores what it does. These weights are the starting values from the mockup; 5.11 calibrates them.

| Part | Points |
| --- | --- |
| Tier of each member (T0 = 4, T0.5 = 3.5, T1 = 3, T2 = 2, T3 = 1, unranked = 1) | 5 × value, per member |
| Team has a damage dealer (Attack, Anomaly or Rupture) | +15 |
| Team has Stun, Support or Defense | +10 |
| Two Attack damage dealers | −8 |
| Two Anomaly members with different attributes (Disorder; called Vortex when Velina is in the team) | +5 |
| Each member whose Additional Ability is met | +4 each |
| Each approved pair rule that applies (synergy positive, anti-synergy negative) | rule points |
| Meta: trio appears in current endgame usage | min(15, usage % × 2) |
| Meta: trio is a guide best team (when not in usage) | +6 |

```ts
// Scores one trio and explains it. Pure: same input, same output.
export function scoreTeam(ids: string[], x: EngineInput): TeamScore {
	const m = ids.map((id) => x.characters.find((c) => c.id === id)!);
	const parts: ScorePart[] = [];
	const add = (label: string, pts: number, kind: 'base' | 'synergy' | 'anti' | 'meta' = 'base') =>
		pts && parts.push({ label, pts, kind });

	for (const c of m) add(`${c.name} tier`, 5 * tierValue(x.tiers.get(c.id)?.tier));
	const dps = m.filter((c) => ['Attack', 'Anomaly', 'Rupture'].includes(c.role));
	if (dps.length) add('Has a damage dealer', 15);
	if (m.some((c) => ['Stun', 'Support', 'Defense'].includes(c.role))) add('Stun or support coverage', 10);
	if (m.filter((c) => c.role === 'Attack').length >= 2) add('Two Attack DPS compete for field time', -8);
	const anomaly = m.filter((c) => c.role === 'Anomaly');
	if (anomaly.length >= 2 && new Set(anomaly.map((c) => c.attribute)).size > 1)
		add(ids.includes(VELINA) ? 'Cross-attribute anomalies (Vortex)' : 'Cross-attribute anomalies (Disorder)', 5, 'synergy');
	for (const c of m) if (aaMet(c, m)) add(`${c.name} Additional Ability`, 4, 'synergy');

	const clashes: PairRule[] = [];
	for (const r of x.rules) if (r.kind !== 'lead' && ruleApplies(r, m)) {
		add(r.why, r.points, r.points < 0 ? 'anti' : 'synergy');
		if (r.points < 0) clashes.push(r);
	}

	const usage = usageFor(ids, x.usage); // best appearance % across modes and stages
	if (usage) add(`Endgame usage ${usage.toFixed(1)}%`, Math.min(15, usage * 2), 'meta');
	else if (inGuide(ids, x.guideTeams)) add('Guide best team', 6, 'meta');

	const total = parts.reduce((s, p) => s + p.pts, 0);
	return { ids: orderTeam(ids, x), total: Math.max(0, Math.min(100, Math.round(total))), parts, clashes };
}
```

`ruleApplies` handles both forms: a pair (`a` and `b` both present) and a tag (`b = 'needs:disorder'` matches any member whose kit is tagged that way). The Velina × Kafka and Velina × Miyabi rules from the mockup are seeded as approved `origin: 'guide'` rules in a migration, each with its reason and source link. Velina's anti-synergy is better written as one tag rule (`a = Velina`, `b = 'needs:disorder'`, −18) so it covers every Disorder-reliant agent, including future ones once their kit is tagged. Tags cannot come from simple text patterns: Velina's official kit text describes Vortex without ever saying it replaces Disorder, and Kafka's never uses the word Disorder (it describes Shock). Tags therefore come from your own rules now and from AI extraction of guide text in [Phase 9](11-phase-9-ai-assist.md).

## 5.4 Agent order

`orderTeam(ids, x)`: if an approved `lead` rule names a member, that member goes first (e.g. Remielle leads so she can open with her EX Special). Otherwise order by role: Support or Defense, then Stun, then damage dealers, ties broken by tier. The reason for the leader is returned with the team so the UI can show it under the LEAD marker.

## 5.5 Every synergistic team

```ts
// Enumerates all trios from the chosen pool and keeps only ones with real synergy:
// a damage dealer AND (at least two Additional Abilities met OR the trio appears in usage or guides).
export function allTeams(x: EngineInput, pool: 'owned' | 'projected', minScore = 0): TeamScore[] {
	const ids = [...x.owned.keys(), ...(pool === 'projected' ? x.projected : [])];
	const out: TeamScore[] = [];
	for (let i = 0; i < ids.length; i++)
		for (let j = i + 1; j < ids.length; j++)
			for (let k = j + 1; k < ids.length; k++) {
				const trio = [ids[i]!, ids[j]!, ids[k]!];
				if (!hasSynergy(trio, x)) continue;
				const s = scoreTeam(trio, x);
				if (s.total >= minScore) out.push(s);
			}
	return out.sort((a, b) => b.total - a.total);
}
```

Forty agents give 9,880 trios; this takes milliseconds, so no pruning is needed. Mark each team that includes a projected agent so the UI can badge it.

## 5.6 Teams for an endgame mode

Shiyu Defense needs two teams and Deadly Assault three, with no agent in two teams. `bestDisjoint(teams, n)` takes the top 200 from `allTeams` and searches combinations depth-first, pruning any branch whose best possible total cannot beat the best found so far. When the stage data from zzz-build lists recommended attributes or weaknesses, add +5 per member that matches before choosing.

## 5.7 Pull priority and free S-rank pick

Both answer the same question: how much better do my teams get with this agent?

```ts
// Marginal value of adding one agent: the gain in the best Shiyu pair plus the best Deadly Assault trio.
export function marginalValue(id: string, x: EngineInput): Gain {
	const before = endgameValue(x);
	const after = endgameValue({ ...x, owned: new Map(x.owned).set(id, { rank: 0, level: 60 }) });
	return { id, gain: after - before, newTeams: diffTeams(before, after) };
}
```

- **Pull priority** ranks every upcoming or wanted banner agent by `gain`, then shows the cost from 5.8 next to it. A duplicate (Mindscape) adds a fixed small gain per rank until [Phase 9](11-phase-9-ai-assist.md)'s AI summaries describe what each Mindscape changes.
- **Free S-rank pick** runs the same function over the selector's pool. Agents you already own score only their Mindscape gain, so the advice naturally favours missing roles.

## 5.8 Pull odds

```ts
// Exact distribution of how many featured S-ranks N pulls give, from the current pity and guarantee.
// State: pity (pulls since last S) and whether the next S is guaranteed featured.
export function featuredOdds(r: PityRules, pity: number, guaranteed: boolean, pulls: number, maxCopies = 7): number[] {
	const rate = (n: number) => (n >= r.hard ? 1 : n < r.softStart ? r.baseRate : Math.min(1, r.baseRate + (n - r.softStart + 1) * r.softStep));
	// dp[p][g][c] = probability of being at pity p, guarantee g, with c featured copies
	let dp = new Map<string, number>([[`${pity}|${+guaranteed}|0`, 1]]);
	for (let i = 0; i < pulls; i++) {
		const next = new Map<string, number>();
		const put = (k: string, v: number) => next.set(k, (next.get(k) ?? 0) + v);
		for (const [key, prob] of dp) {
			const [p, g, c] = key.split('|').map(Number) as [number, number, number];
			const hit = rate(p + 1);
			put(`${p + 1}|${g}|${c}`, prob * (1 - hit)); // no S-rank
			const win = g ? 1 : r.featuredChance;
			put(`0|0|${Math.min(c + 1, maxCopies)}`, prob * hit * win); // featured
			if (!g) put(`0|1|${c}`, prob * hit * (1 - win)); // lost the 50/50
		}
		dp = next;
	}
	const byCopies = Array(maxCopies + 1).fill(0);
	for (const [key, prob] of dp) byCopies[Number(key.split('|')[2])] += prob;
	return byCopies; // P(exactly c copies); the UI shows P(at least c)
}
```

Also export `expectedPulls` (mean pulls to one featured copy) and `worstCase` (hard pity × 2 when not guaranteed). Test against the mockup figures: from pity 34 without the guarantee, about 70 pulls on average for the agent and 131 with the W-Engine; worst cases 146 and 306.

Current pity and guarantee come from the imported gacha log ([4.5](06-phase-4-hoyolab-sidecar.md#45-zzz-data--srcsidecarzzzpy)): count pulls since the last S-rank per channel, and whether that S-rank was off-banner. Without a log, pity defaults to 0 with no guarantee; set it with cli.ts pity \<channel> \<n> \<guaranteed> until [Phase 6](08-phase-6-web-app.md) adds the override field on the Pulls page.

## 5.9 Income and the plan simulator

**Income** is a list of dated grants, each with provenance:

- Synced events with a currency amount ([Phase 2](04-phase-2-sync-pipeline-and-the-zzz.md)), on their end date (or spread over their duration when they are dailies).
- Recurring sources (daily activity, Inter-Knot membership, endgame resets, monthly shop tickets) defined in the adapter's `income` config. Take each value from the in-game reward screens or the official wiki, mark it `estimate`, and let the user turn each on or off (for example the membership).
- Your current Polychromes and tapes from the Pulls page.

**The simulator** plays a plan (an ordered list of targets: agent, optionally W-Engine) 10,000 times. Each run walks the banners in date order, adds income as dates pass, pulls on each target until it hits or the currency runs out, and carries pity and the guarantee forward on each channel (agent pity carries across agent banners; W-Engine pity is separate). Output per target: probability of success, median pulls spent, and expected leftover currency. Use a seeded random generator (for example a small mulberry32) so results are stable between refreshes and tests.

## 5.10 Farming planner

The [Phase 2](04-phase-2-sync-pipeline-and-the-zzz.md) sources fetched per-agent material pages but did not store them. Add that now:

1. Add `material_costs` (game, character id, stage, material id, count) and `materials` (game, id, name, source activity, Battery cost per run, average drops per run) to the schema; generate and migrate.
2. Extend the `static` job so the zzz-build `/agents/<slug>/materials` parser writes `material_costs`, and HoYoWiki item pages (menu for materials) fill `materials`. Drop rates that no source states stay `estimate` and editable.
3. `farmingPlan(goals, inventory, materials, batteryPerDay)` subtracts inventory from the summed costs of every goal, groups by activity, and returns runs per day and days to finish. Battery per day comes from the notes job ([4.10](06-phase-4-hoyolab-sidecar.md#410-add-the-account-jobs)): max charge and recovery time.

## 5.11 Calibration

When you have at least one cycle of your own endgame results (4.10 `endgame` job), fit the score weights by least-squares regression of team score against your actual Shiyu and Deadly Assault scores for the teams you used. Keep weights within ±50% of the defaults so a small sample cannot invert them. This is plain statistics, not AI.

## 5.12 Wire it into the worker

- Add `engine_cache` (profile id, kind, key, json, computed at) to the schema; generate and migrate.
- `apps/worker/src/engine-input.ts` builds an `EngineInput` from the database.
- Add the `engine.refresh` subscriber to the [Phase 3](05-phase-3-worker-and-scheduler.md) event loop. On `roster.changed`, `banner.scheduled`, `meta.changed`, `character.new` or a rule approval, it recomputes `allTeams` (owned and projected), endgame picks, pull priority, free-pick advice and plan results, and writes them to `engine_cache`.
- Add `cli.ts teams` to print the top 10 teams with their order and score parts, so you can check results before any UI exists.

## 5.13 Build score

The Agent detail page shows how close each agent's gear is to the recommended build.

1. Add `builds` (game, character id, recommended W-Engines in order, Drive Disc sets, main stats per slot, sub-stat priority, provenance) to the schema; generate and migrate. Extend the `static` job so the zzz-build `/agents/<slug>/build` parser from 2.8 writes it.
2. `buildScore(rosterEntry, build)` returns 0–100 from four parts: W-Engine (100 for the first recommendation, less for later ones), set bonuses matched (4-piece and 2-piece), main stats matched per slot, and sub-stat rolls on priority stats. Return the parts so the page can show what to change.
3. The `engine.refresh` subscriber also computes build scores for every owned agent into `engine_cache`.

The same data gives the team builder's owned-W-Engine suggestion: for each team slot, the best W-Engine you own from that agent's recommended list.

## Done when

- [ ] `bun test packages/engine` covers every function, including the 50/50 maths and the Velina × Kafka clash lowering a team's score.
- [ ] `cli.ts teams` lists your top teams, with Remielle leading her teams and no Velina team that also includes Kafka near the top.
- [ ] `featuredOdds` reproduces the mockup's expected pulls and worst cases from pity 34.
- [ ] `engine_cache` refreshes after a roster sync.

---

[← Phase 4 — HoYoLAB sidecar (sign-in, roster, check-in, codes)](06-phase-4-hoyolab-sidecar.md) · [Contents](README.md) · [Phase 6 — Web app (SvelteKit 3, themed per game) →](08-phase-6-web-app.md)
