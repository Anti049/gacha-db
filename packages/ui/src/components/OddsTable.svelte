<!-- Chance of the featured agent (and agent + W-Engine) within 40–180 pulls, computed in the browser from
     the exact odds (pure and fast). -->
<script lang="ts">
	import type { PityRules } from '@gp/core';
	import { chanceWithin, convolve, featuredPmf } from '@gp/engine';
	let {
		agent,
		weapon,
		agentState,
		weaponState
	}: { agent: PityRules; weapon: PityRules; agentState: { pity: number; guaranteed: boolean }; weaponState: { pity: number; guaranteed: boolean } } = $props();
	const a = $derived(featuredPmf(agent, agentState));
	const both = $derived(convolve(a, featuredPmf(weapon, weaponState)));
	const steps = [40, 60, 80, 100, 120, 140, 160, 180];
	const pct = (x: number) => `${Math.round(x * 100)}%`;
</script>

<table class="odds">
	<thead><tr><th scope="col">Pulls</th>{#each steps as s (s)}<th scope="col" class="mono">{s}</th>{/each}</tr></thead>
	<tbody>
		<tr><th scope="row">Agent</th>{#each steps as s (s)}<td class="mono">{pct(chanceWithin(a, s))}</td>{/each}</tr>
		<tr><th scope="row">+ W-Engine</th>{#each steps as s (s)}<td class="mono">{pct(chanceWithin(both, s))}</td>{/each}</tr>
	</tbody>
</table>

<style>
	.odds { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
	th, td { padding: 6px 8px; text-align: right; border-bottom: 1px solid var(--line); }
	th[scope='row'] { text-align: left; color: var(--muted); font-weight: 600; }
	thead th { color: var(--muted); font-weight: 600; }
</style>
