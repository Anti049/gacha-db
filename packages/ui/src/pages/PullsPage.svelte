<!-- Pulls & Resources (6.6): pity and guarantee per channel (from the log, with an override), the odds table,
     "afford by" from income with provenance, pull priority and the plan simulator's results. -->
<script lang="ts">
	import type { PityRules } from '@gp/core';
	import type { Action } from 'svelte/action';
	import OddsTable from '../components/OddsTable.svelte';
	import ProvenanceBadge from '../components/ProvenanceBadge.svelte';
	import type { pullsView } from '../data/views';

	type View = Awaited<ReturnType<typeof pullsView>>;
	let { v, rules, base, enhance = () => {} }: { v: View; rules: { character: PityRules; weapon: PityRules }; base: string; enhance?: Action<HTMLFormElement> } = $props();

	const agent = $derived(v.odds?.pity.agent ?? v.account?.pity.agent ?? { pity: 0, guaranteed: false });
	const weapon = $derived(v.odds?.pity.weapon ?? v.account?.pity.weapon ?? { pity: 0, guaranteed: false });
	const onHand = $derived(v.plan?.startPulls ?? Math.floor((v.account?.polychrome ?? 0) / 160) + (v.account?.tapes ?? 0));
	const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
	/** Pulls available by a date: on hand plus income up to it. */
	const byDate = (iso: string) => onHand + (v.plan?.income ?? []).filter((g) => g.at <= iso).reduce((s, g) => s + g.pulls, 0);
	const pct = (x: number) => `${Math.round(x * 100)}%`;
</script>

<h1 class="display">Pulls &amp; Resources</h1>

<div class="grid">
	<section class="card pad">
		<h2 class="display h2">On hand</h2>
		<p class="big display">{onHand} <span class="label">pulls</span></p>
		<p class="muted">{v.account?.polychrome ?? '—'} Polychrome · {v.account?.tapes ?? '—'} Encrypted Master Tapes</p>
		{#if !v.account?.lastSyncAt}<p class="small muted">Link HoYoLAB on the Accounts page to fill these in.</p>{/if}
	</section>
	<section class="card pad">
		<h2 class="display h2">Pity</h2>
		{#each [['agent', 'Exclusive Channel', agent, 90], ['weapon', 'W-Engine Channel', weapon, 80]] as const as [key, label, st, hard] (key)}
			<div class="pity">
				<span>{label}</span>
				<span class="mono">{st.pity}/{hard}</span>
				{#if st.guaranteed}<span class="tag" style="color:var(--good)">Next S guaranteed</span>{/if}
				<div class="bar" style="flex-basis:100%"><span style="width:{(st.pity / hard) * 100}%"></span></div>
			</div>
		{/each}
		<details>
			<summary class="small">Override (no signal log yet)</summary>
			<form method="POST" action="?/pity" use:enhance class="row">
				<select class="input" name="channel" aria-label="Channel"><option value="agent">Agent</option><option value="weapon">W-Engine</option></select>
				<input class="input" name="pity" type="number" min="0" max="89" placeholder="Pity" aria-label="Pity" style="width:80px" />
				<label class="row small"><input type="checkbox" name="guaranteed" /> Guaranteed</label>
				<button class="btn">Set</button>
			</form>
		</details>
	</section>
</div>

<section class="card pad">
	<h2 class="display h2">Odds from here</h2>
	<OddsTable agent={rules.character} weapon={rules.weapon} agentState={agent} weaponState={weapon} />
	{#if v.odds}<p class="small muted">On average {Math.round(v.odds.agent.expected)} pulls for the agent (at worst {v.odds.agent.worst}), {Math.round(v.odds.agent.expected + v.odds.weapon.expected)} with the W-Engine.</p>{/if}
</section>

<section class="card pad">
	<h2 class="display h2">Banners and what you can afford</h2>
	{#each v.banners as b (b.id)}
		<div class="banner card-2">
			<span class="tag" style="color:{b.kind === 'character' ? 'var(--accent)' : 'var(--rank-a)'}">{b.kind === 'character' ? 'Agent' : 'W-Engine'}</span>
			<b>{b.featuredNames.join(', ')}</b>
			<span class="muted">{b.channelName} · {b.startAt ? fmt(b.startAt) : 'after the update'} – {fmt(b.endAt)}</span>
			<span class="mono">{Math.floor(byDate(b.endAt))} pulls by then</span>
			<ProvenanceBadge confidence={b.provenance.confidence} source={b.provenance.source} />
		</div>
	{:else}<p class="muted">No open banners in the data yet.</p>{/each}
	{#if v.plan?.income.length}
		<details>
			<summary class="small">Income counted ({v.plan.income.length} grants)</summary>
			<ul class="income">{#each v.plan.income as g, i (i)}<li><span class="mono">{fmt(g.at)}</span><span>{g.label}</span><span class="mono">+{g.pulls.toFixed(1)}</span><ProvenanceBadge confidence={g.confidence} /></li>{/each}</ul>
		</details>
	{/if}
</section>

<div class="grid">
	<section class="card pad">
		<h2 class="display h2">Pull priority</h2>
		{#each v.priority as p, i (p.id)}
			<div class="prio"><span class="display num">{i + 1}</span><a class="link" href="{base}/agent/{p.id}">{p.name}</a><span class="mono">+{p.gain} {p.duplicate ? '(Mindscape)' : ''}</span><span class="small muted">~{p.expectedPulls} pulls</span></div>
		{:else}<p class="muted">Nothing on the banners or your wishlist yet.</p>{/each}
	</section>
	<section class="card pad">
		<h2 class="display h2">Your plan</h2>
		{#each v.plan?.targets ?? [] as t (t.id)}
			<div class="prio"><b>{t.label}</b><span class="mono">{pct(t.success)}</span><span class="small muted">median {t.medianSpent} pulls · ~{Math.round(t.expectedLeft)} left after</span></div>
		{:else}<p class="muted">Mark agents as Planned on the Agents page to simulate them here.</p>{/each}
	</section>
</div>

<style>
	h1 { font-size: 2.6rem; margin: 0 0 12px; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 12px; margin-bottom: 12px; }
	.pad { padding: 16px; margin-bottom: 12px; }
	.grid .pad { margin-bottom: 0; }
	.h2 { font-size: 1.3rem; margin: 0 0 10px; }
	.big { font-size: 3rem; color: var(--accent); margin: 0; }
	.muted { color: var(--muted); }
	.small { font-size: 0.8rem; }
	.pity { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 10px; }
	.pity > span:first-child { flex: 1; }
	.row { display: flex; gap: 8px; align-items: center; margin-top: 8px; }
	.banner { display: flex; gap: 10px; align-items: center; padding: 8px 10px; margin-bottom: 6px; flex-wrap: wrap; }
	.banner .muted { flex: 1; font-size: 0.82rem; }
	.income { list-style: none; padding: 0; font-size: 0.8rem; }
	.income li { display: grid; grid-template-columns: 70px 1fr 60px auto; gap: 8px; padding: 2px 0; }
	.prio { display: flex; gap: 10px; align-items: baseline; padding: 6px 0; border-bottom: 1px solid var(--line); }
	.num { color: var(--accent); font-size: 1.4rem; }
</style>
