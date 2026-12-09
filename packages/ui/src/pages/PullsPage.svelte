<!--
  Pulls & Resources, as the mockup (ZZZ-Pulls-Resources.dc.html): the target agent (with the "also pull her
  W-Engine" toggle and pity), what you will have by the channel's close against the expected and worst-case
  cost, odds by pulls spent as paired bars, the plan simulator's results per planned target, then "Earn it"
  (dated income, ticked off as done, with your recurring income sources) beside "Build her" (the target's
  materials against your inventory, with a Battery estimate).
-->
<script lang="ts">
	import type { PityRules } from '@gp/core';
	import { chanceWithin, convolve, expectedPulls, featuredPmf, type RecurringSource, worstCase } from '@gp/engine';
	import type { Action } from 'svelte/action';
	import MetaLine from '../components/MetaLine.svelte';
	import Tile from '../components/Tile.svelte';
	import type { pullsView } from '../data/views';

	type View = Awaited<ReturnType<typeof pullsView>>;
	interface Target { id: string; name: string; iconUrl: string | null; attribute: string; banner: View['banners'][number] | null; signature: string | null }
	let {
		v,
		rules,
		base,
		query,
		meta = null,
		target = null,
		choices = [],
		mats = [],
		farm = null,
		recurring = [],
		income = [],
		earned = [],
		enhance = () => {},
	}: {
		v: View;
		rules: { character: PityRules; weapon: PityRules };
		base: string;
		query: URLSearchParams;
		meta?: { version: string | null; syncedAt: string } | null;
		target?: Target | null;
		choices?: { id: string; name: string }[];
		mats?: { name: string; need: number; have: number; activity: string | null }[];
		farm?: { battery: number; days: number } | null;
		recurring?: RecurringSource[];
		income?: string[];
		earned?: string[];
		enhance?: Action<HTMLFormElement>;
	} = $props();

	const withEngine = $derived(query.get('w') === '1');
	const planIdx = $derived(Number(query.get('plan') ?? 0) || 0);
	const agent = $derived(v.odds?.pity.agent ?? v.account?.pity.agent ?? { pity: 0, guaranteed: false });
	const weapon = $derived(v.odds?.pity.weapon ?? v.account?.pity.weapon ?? { pity: 0, guaranteed: false });
	const onHand = $derived(v.plan?.startPulls ?? Math.floor((v.account?.polychrome ?? 0) / 160) + (v.account?.tapes ?? 0));
	const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
	const days = (iso: string) => Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000));
	/** Pulls available by a date: on hand plus income up to it. */
	const byDate = (iso: string) => onHand + (v.plan?.income ?? []).filter((g) => g.at <= iso).reduce((s, g) => s + g.pulls, 0);
	const closes = $derived(target?.banner?.endAt ?? null);
	const have = $derived(Math.floor(closes ? byDate(closes) : onHand));

	// Exact odds in the browser: the agent alone, and agent + W-Engine (the channels have separate pity).
	const pmfAgent = $derived(featuredPmf(rules.character, agent));
	const pmfBoth = $derived(convolve(pmfAgent, featuredPmf(rules.weapon, weapon)));
	const pmf = $derived(withEngine ? pmfBoth : pmfAgent);
	const expected = $derived(Math.round(expectedPulls(pmf)));
	const worst = $derived(worstCase(pmf));
	const STEPS = [40, 60, 80, 100, 120, 140, 160, 180];
	const pct = (x: number) => `${Math.round(x * 100)}%`;
	const verdict = $derived(
		have >= worst
			? `${withEngine ? 'Agent + W-Engine' : 'Agent only'}: covered even in the worst case, with ${have - worst} pulls spare.`
			: have >= expected
				? `${withEngine ? 'Agent + W-Engine' : 'Agent only'}: on track for the expected cost, short ${worst - have} pulls in the worst case.`
				: `${withEngine ? 'Agent + W-Engine' : 'Agent only'}: ${expected - have} pulls short of the expected cost.`,
	);
	/** A link to this page with one query value set or cleared. */
	const withQuery = (key: string, value: string | null) => {
		const q = new URLSearchParams(query);
		if (value === null) q.delete(key);
		else q.set(key, value);
		return `?${q.toString()}`;
	};
	const plan = $derived(v.plan?.targets[Math.min(planIdx, (v.plan?.targets.length ?? 1) - 1)] ?? null);
	const TAG: Record<string, [string, string]> = { official: ['OFFICIAL', '#5EE0A6'], ocr: ['OCR', '#8EC5FF'], estimate: ['EST', '#F5B971'], manual: ['MANUAL', '#C9C9C2'] };
	const tag = (c: string) => TAG[c] ?? TAG.estimate ?? ['EST', '#F5B971'];
	/**
	 * The Earn it rows: one per income label, soonest first. A label seen once is a dated grant (an event,
	 * a notice); one that repeats is ongoing income, shown with its interval and the total until the close.
	 */
	const earnRows = $derived.by(() => {
		const until = closes ?? '9999';
		const groups = new Map<string, { label: string; first: string; count: number; pulls: number; confidence: string; gap: number | null }>();
		for (const g of v.plan?.income ?? []) {
			if (g.at > until) continue;
			const cur = groups.get(g.label);
			if (!cur) groups.set(g.label, { label: g.label, first: g.at, count: 1, pulls: g.pulls, confidence: g.confidence, gap: null });
			else {
				cur.gap ??= Math.round((Date.parse(g.at) - Date.parse(cur.first)) / 86_400_000);
				cur.count++;
				cur.pulls += g.pulls;
			}
		}
		return [...groups.values()].sort((a, b) => a.count - b.count || a.first.localeCompare(b.first));
	});
	const fmtCount = (n: number) => (n >= 100_000 ? `${(n / 1_000_000).toFixed(2)}M` : n.toLocaleString('en-US'));
</script>

<MetaLine {meta} />

<div class="zz-cols" style="gap: 20px; align-items: stretch">
	<section class="zz-card target" style="flex: 1 1 420px" aria-labelledby="target-h">
		<span id="target-h" class="zz-monos">TARGET</span>
		{#if target}
			<div class="zz-row" style="gap: 14px; margin: 12px 0 18px">
				<Tile name={target.name} src={target.iconUrl} attribute={target.attribute} size={64} />
				<div>
					<div class="tn">{target.name}</div>
					<span class="zz-monol">{closes ? `Channel closes ${fmt(closes)} · ${days(closes)} days` : 'No channel dates yet'}</span>
				</div>
			</div>
			{#if target.signature}
				<a class="check" href={withQuery('w', withEngine ? null : '1')} role="switch" aria-checked={withEngine}><span class="box" class:on={withEngine}>{withEngine ? '✓' : ''}</span>Also pull her W-Engine, {target.signature}</a>
			{/if}
			<div class="zz-monol" style="margin-top: 16px; display: flex; gap: 18px; flex-wrap: wrap">
				<span>Pity {agent.pity}/90</span><span>50/50 {agent.guaranteed ? 'lost — next is hers' : 'not lost'}</span><span>W-Engine pity {weapon.pity}/80</span>
			</div>
			{#if choices.length > 1}
				<form method="GET" class="zz-row" style="gap: 8px; margin-top: 14px">
					<label class="zz-monos" for="tgt">CHANGE TARGET</label>
					<select id="tgt" class="zz-input" name="target" onchange={(e) => (e.currentTarget as HTMLSelectElement).form?.requestSubmit()}>{#each choices as c (c.id)}<option value={c.id} selected={c.id === target.id}>{c.name}</option>{/each}</select>
				</form>
			{/if}
		{:else}
			<p class="zz-sub">No agent banner in the data yet.</p>
		{/if}
		<details class="ovr">
			<summary class="zz-monos">SET PITY BY HAND</summary>
			<form method="POST" action="?/pity" use:enhance class="zz-row" style="gap: 8px; margin-top: 8px">
				<select class="zz-input" name="channel" aria-label="Channel"><option value="agent">Agent</option><option value="weapon">W-Engine</option></select>
				<input class="zz-input" name="pity" type="number" min="0" max="89" placeholder="Pity" aria-label="Pity" style="width: 90px" />
				<label class="zz-row" style="gap: 6px; font-size: 13px"><input type="checkbox" name="guaranteed" /> Guaranteed</label>
				<button class="zz-btn">Set</button>
			</form>
		</details>
	</section>

	<section class="zz-light have" style="flex: 1.4 1 520px" aria-label="What you will have">
		<span class="zz-monob" style="letter-spacing: 0.06em; color: #141414">BY {closes ? fmt(closes).toUpperCase() : 'THE CHANNEL CLOSE'} YOU'LL HAVE</span>
		<div class="nums">
			<div><span class="n">{have}</span><span class="cap">pulls ({onHand} now + {have - onHand} to earn)</span></div>
			<div><span class="n2">{expected}</span><span class="cap">expected cost</span></div>
			<div><span class="n2">{worst}</span><span class="cap">worst case</span></div>
		</div>
		<div class="hbar" role="img" aria-label="{have} pulls against a worst case of {worst}"><span style="width: {Math.min(100, Math.round((have / Math.max(1, worst)) * 100))}%"></span></div>
		<strong style="font-size: 15px">{verdict}</strong>
	</section>
</div>

<section class="zz-card" aria-labelledby="odds-h">
	<div class="zz-titlerow" style="gap: 12px"><h2 id="odds-h" class="zz-h2s">Odds by pulls spent</h2><span class="zz-monol">From pity {agent.pity} · 50/50 {agent.guaranteed ? 'lost' : 'not lost'} · W-Engine channel 75/25</span></div>
	<div class="chart">
		{#each STEPS as n (n)}
			{@const a = chanceWithin(pmfAgent, n)}
			{@const b = chanceWithin(pmfBoth, n)}
			<div class="grp">
				<div class="bars"><span class="ba" style="height: {a * 140}px"></span><span class="bb" style="height: {b * 140}px"></span></div>
				<span class="zz-monob">{pct(a)} · {pct(b)}</span>
				<span class="zz-monos">{n} PULLS</span>
			</div>
		{/each}
	</div>
	<div class="zz-monos legend"><span><i class="sw" style="background: #d4f34a"></i>{target?.name.toUpperCase() ?? 'AGENT'}</span><span><i class="sw" style="background: #ff8a3d"></i>{target?.name.toUpperCase() ?? 'AGENT'} + {target?.signature?.toUpperCase() ?? 'W-ENGINE'}</span><span>YOU'LL HAVE {have}{closes ? ` BY ${fmt(closes).toUpperCase()}` : ''}</span></div>
</section>

<section class="zz-card" aria-labelledby="sim-h">
	<div class="zz-titlerow" style="gap: 12px"><h2 id="sim-h" class="zz-h2s">Plan simulator</h2><span class="zz-monol">Simulated runs · pity carries between exclusive channels · {onHand} pulls now</span></div>
	{#if v.plan?.targets.length}
		<div class="zz-row" style="gap: 6px; margin: 14px 0">{#each v.plan.targets as t, i (t.id)}<a class="zz-btn" class:on={t === plan} href={withQuery('plan', String(i))}>{t.label}</a>{/each}</div>
		{#if plan}
			<div class="zz-row" style="gap: 26px; align-items: center; flex-wrap: wrap">
				<div><span class="big">{pct(plan.success)}</span><span class="zz-monos" style="display: block">CHANCE THE WHOLE PLAN SUCCEEDS</span></div>
				<div><span class="mid">{Math.round(plan.expectedLeft)}</span><span class="zz-monos" style="display: block">AVG PULLS LEFT AFTER</span></div>
				<div style="flex: 1; min-width: 240px"><div class="zz-bar" style="height: 14px"><span style="width: {plan.success * 100}%"></span></div><p class="zz-sub" style="margin: 8px 0 0">Median {plan.medianSpent} pulls spent{plan.agentSuccess !== plan.success ? `; the agent alone succeeds ${pct(plan.agentSuccess)} of the time` : ''}.</p></div>
			</div>
		{/if}
	{:else}
		<p class="zz-sub" style="margin: 12px 0 0">Mark agents as planned on their pages to simulate them here.</p>
	{/if}
</section>

<div class="zz-cols" style="gap: 24px; align-items: flex-start">
	<section style="flex: 3 1 560px; min-width: 0" aria-labelledby="earn-h">
		<h2 id="earn-h" class="zz-h2">Earn it — checklist</h2>
		<p class="zz-monol" style="margin: 6px 0 14px">Until the channel closes · OFFICIAL = notice text · OCR = read from the notice image · EST = automatic estimate</p>
		<table class="tbl">
			<thead><tr><th>DONE</th><th>ACTIVITY</th><th>WHEN</th><th>REWARD</th></tr></thead>
			<tbody>
				{#each earnRows as g (g.label)}
					{@const done = earned.includes(g.label)}
					<tr>
						<td><form method="POST" action="?/earned" use:enhance><input type="hidden" name="label" value={g.label} /><button class="cb" class:on={done} aria-pressed={done} aria-label="{done ? 'Untick' : 'Tick'} {g.label}">{done ? '✓' : ''}</button></form></td>
						<td><b class:struck={done}>{g.label}</b>{#if g.count > 1}<span class="zz-sub" style="display: block; font-size: 12px">{g.count} times before the close</span>{/if}</td>
						<td class="mono">{g.count === 1 ? fmt(g.first) : g.gap === 1 ? 'daily' : g.gap ? `every ${g.gap}d` : 'ongoing'}</td>
						<td>{Math.round(g.pulls * 160).toLocaleString('en-US')} Poly <span class="src" style="color: {tag(g.confidence)[1]}">{tag(g.confidence)[0]}</span></td>
					</tr>
				{:else}
					<tr><td colspan="4" class="zz-sub">No income counted yet: turn on sources below or wait for event notices to sync.</td></tr>
				{/each}
			</tbody>
		</table>
		<details class="inc">
			<summary class="zz-monob">RECURRING INCOME COUNTED ({income.length} OF {recurring.length})</summary>
			{#each recurring as r (r.id)}
				<form method="POST" action="?/income" use:enhance class="incrow">
					<input type="hidden" name="id" value={r.id} />
					<button class="cb" class:on={income.includes(r.id)} aria-pressed={income.includes(r.id)} aria-label="Count {r.label}">{income.includes(r.id) ? '✓' : ''}</button>
					<span class="grow"><b>{r.label}</b> <span class="zz-sub" style="font-size: 12px">· {r.note}</span></span>
					<span class="mono">{r.polychrome ? `${r.polychrome} Poly` : ''}{r.tapes ? ` + ${r.tapes} tapes` : ''} / {r.every}</span>
				</form>
			{/each}
		</details>
	</section>

	<section style="flex: 2 1 380px; min-width: 0" aria-labelledby="build-h">
		<h2 id="build-h" class="zz-h2">Build {target ? 'her' : 'them'}</h2>
		<p class="zz-monol" style="margin: 6px 0 14px">Lv 60 · full skills and core · counts you have from Goals &amp; Farming</p>
		<div class="mats">
			{#each mats as m (m.name)}
				<div class="mrow">
					<span class="grow"><b>{m.name}</b>{#if m.activity}<span class="zz-sub" style="display: block; font-size: 12px">{m.activity}</span>{/if}</span>
					<span class="mono r">{fmtCount(m.have)}/{fmtCount(m.need)}{#if m.have < m.need}<span class="zz-orange" style="display: block">−{fmtCount(m.need - m.have)}</span>{:else}<span class="zz-good" style="display: block">✓</span>{/if}</span>
				</div>
			{:else}<p class="zz-sub" style="padding: 14px">No material list for this agent yet.</p>{/each}
		</div>
		{#if farm && farm.battery > 0}
			<div class="farm">
				<span class="zz-monos" style="color: #141414">FARMING ESTIMATE</span>
				<span class="fe">≈ {farm.battery.toLocaleString('en-US')} Battery · {farm.days} days</span>
				<span style="font-size: 13px">At 240 a day. <a href="{base}/goals" style="color: #141414; text-decoration: underline">Plan it on Goals &amp; Farming</a></span>
			</div>
		{/if}
	</section>
</div>

<style>
	.target { border: 2px solid #d4f34a; }
	.tn { font: 400 36px/1 Anton, sans-serif; text-transform: uppercase; color: #f1f1ec; }
	.check { display: inline-flex; gap: 10px; align-items: center; color: #f1f1ec !important; font-size: 15px; text-decoration: none; }
	.box, .cb { width: 22px; height: 22px; border: 1px solid #555; background: #f1f1ec; display: inline-flex; align-items: center; justify-content: center; font: 700 14px Archivo, sans-serif; color: #0a0a0a; padding: 0; cursor: pointer; }
	.box.on { background: #d4f34a; border-color: #d4f34a; }
	.cb { background: #fff; }
	.cb.on { background: #5ee0a6; border-color: #5ee0a6; }
	.ovr { margin-top: 14px; }
	.ovr summary { cursor: pointer; }
	.have { padding: 22px; display: flex; flex-direction: column; gap: 14px; }
	.nums { display: flex; gap: 40px; align-items: flex-end; flex-wrap: wrap; }
	.nums div { display: flex; flex-direction: column; }
	.n { font: 400 64px/1 Anton, sans-serif; }
	.n2 { font: 400 44px/1 Anton, sans-serif; }
	.cap { font-size: 13px; }
	.hbar { height: 14px; background: #d6d6cf; }
	.hbar span { display: block; height: 100%; background: #141414; }
	.chart { display: grid; grid-template-columns: repeat(8, 1fr); gap: 12px; margin-top: 18px; align-items: end; }
	.grp { display: flex; flex-direction: column; align-items: center; gap: 4px; }
	.bars { display: flex; gap: 4px; align-items: flex-end; height: 140px; width: 100%; border-bottom: 1px solid #2c2c2c; }
	.ba, .bb { flex: 1; display: block; }
	.ba { background: #d4f34a; }
	.bb { background: #ff8a3d; }
	.legend { display: flex; gap: 18px; margin-top: 12px; flex-wrap: wrap; }
	.sw { display: inline-block; width: 9px; height: 9px; margin-right: 6px; }
	.big { font: 400 64px/1 Anton, sans-serif; color: #f1f1ec; }
	.mid { font: 400 40px/1 Anton, sans-serif; color: #f1f1ec; }
	.tbl { width: 100%; border-collapse: collapse; background: #141414; border: 1px solid #2c2c2c; }
	.tbl th { text-align: left; font: 600 10px 'JetBrains Mono', monospace; color: #a3a39c; padding: 10px 12px; border-bottom: 1px solid #2c2c2c; }
	.tbl td { padding: 12px; border-top: 1px solid #2c2c2c; vertical-align: top; font-size: 14px; color: #f1f1ec; }
	.mono { font-family: 'JetBrains Mono', monospace; font-size: 13px; }
	.src { font: 700 9px 'JetBrains Mono', monospace; margin-left: 4px; }
	.struck { text-decoration: line-through; color: #a3a39c; }
	.inc { margin-top: 14px; }
	.inc summary { cursor: pointer; color: #d4f34a; }
	.incrow { display: flex; gap: 12px; align-items: center; padding: 10px 0; border-bottom: 1px solid #2c2c2c; margin: 0; font-size: 14px; }
	.grow { flex: 1; min-width: 0; }
	.mats { background: #141414; border: 1px solid #2c2c2c; }
	.mrow { display: flex; gap: 12px; padding: 14px 16px; border-bottom: 1px solid #2c2c2c; font-size: 15px; color: #f1f1ec; }
	.r { text-align: right; }
	.farm { margin-top: 14px; background: #d4f34a; color: #141414; padding: 18px; display: flex; flex-direction: column; gap: 6px; }
	.fe { font: 400 28px Anton, sans-serif; }
</style>
