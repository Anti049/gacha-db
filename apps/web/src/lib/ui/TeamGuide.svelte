<!--
  The Team Builder's team guide (mockup ZZZ-Team-Builder, bottom; Phase 9C): for the team in the builder,
  its rotation guide (approved, or the AI draft marked as such), how to play its lead (the member's guide),
  and what each agent brings — read from the live score's own parts, so it always matches the score.
-->
<script lang="ts">
	import type { TeamListEntry } from '@gp/core';
	import type { HubGuide } from '@gp/ui/data';
	import { Tile } from '@gp/ui';
	import SafeMarkdown from './ai/SafeMarkdown.svelte';
	interface Char { id: string; name: string; role: string; attribute: string; iconUrl: string | null }
	let { team, chars, base }: { team: TeamListEntry; chars: Char[]; base: string } = $props();
	let data = $state<{ rotation: HubGuide | null; howto: Record<string, HubGuide | null> } | null>(null);
	$effect(() => {
		const ctl = new AbortController();
		fetch(`${base}/team/guide?ids=${team.ids.join(',')}`, { signal: ctl.signal })
			.then((r) => (r.ok ? r.json() : null))
			.then((d) => (data = d))
			.catch(() => {});
		return () => ctl.abort();
	});
	const byId = $derived(new Map(chars.map((c) => [c.id, c])));
	const name = (id: string) => byId.get(id)?.name ?? id;
	/** A member's contribution: its specialty and attribute, then the score parts that name it. */
	const brings = (id: string) => {
		const c = byId.get(id);
		const parts = team.parts.filter((p) => p.label.includes(name(id)) && p.pts !== 0).map((p) => `${p.label} (${p.pts > 0 ? '+' : ''}${p.pts})`);
		const aa = team.aaActive.includes(id) ? 'Additional Ability on.' : 'Additional Ability off in this team.';
		return { title: `${name(id)} · ${c?.role ?? ''}`, text: [`${c?.attribute ?? ''} ${c?.role ?? ''}.`, aa, ...parts].join(' ') };
	};
	const lead = $derived(team.ids[0] ?? '');
	const leadGuide = $derived(data?.howto[lead] ?? null);
</script>

<div class="zz-titlerow" style="gap: 12px; margin-top: 10px">
	<h2 class="zz-h2s">Team guide: {team.ids.map(name).join(' · ')}</h2>
	<span class="zz-monol">SELECTED TEAM · SCORE {team.total}</span>
</div>
<div class="grid">
	<section class="zz-card">
		<div class="zz-between"><h3 class="zz-h3">Rotation</h3><span class="zz-monos">{data?.rotation ? (data.rotation.status === 'draft' ? 'AI DRAFT' : data.rotation.status.toUpperCase()) : ''}</span></div>
		{#if data?.rotation?.body}
			{#if data.rotation.status === 'draft'}<div class="draft">AI DRAFT · NEEDS REVIEW</div>{/if}
			<SafeMarkdown text={data.rotation.body} />
			<a class="zz-monob zz-lime" href="{base}/guides/{data.rotation.id}">OPEN THE GUIDE →</a>
		{:else}
			<p class="zz-sub" style="margin: 0">{team.lead ? `Order: ${team.lead.why}.` : 'Lead first, as in the builder.'} No rotation guide for this exact team yet; with AI assist on, the best teams get drafts.</p>
		{/if}
	</section>
	<section class="zz-card">
		<div class="zz-between"><h3 class="zz-h3">How to play {name(lead)}</h3><span class="zz-monos">{leadGuide ? (leadGuide.status === 'draft' ? 'AI DRAFT' : leadGuide.status.toUpperCase()) : ''}</span></div>
		{#if leadGuide?.body}
			{#if leadGuide.status === 'draft'}<div class="draft">AI DRAFT · NEEDS REVIEW</div>{/if}
			<SafeMarkdown text={leadGuide.body} />
		{:else}<p class="zz-sub" style="margin: 0">No guide for {name(lead)} yet. <a class="zz-lime" href="{base}/agent/{lead}?tab=howto">The agent's How to play tab</a> links external guides.</p>{/if}
	</section>
	<section class="zz-card">
		<h3 class="zz-h3">What each agent brings</h3>
		<span class="zz-monos">FROM THE SCORE PARTS</span>
		{#each team.ids as id (id)}
			{@const b = brings(id)}
			<div class="zz-line" style="gap: 12px; align-items: flex-start">
				<Tile name={name(id)} src={byId.get(id)?.iconUrl ?? null} attribute={byId.get(id)?.attribute ?? null} size={40} />
				<span><b style="color: #f1f1ec">{b.title}</b><span class="zz-sub" style="display: block; font-size: 13px">{b.text}</span></span>
			</div>
		{/each}
	</section>
</div>

<style>
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; align-items: start; }
	.draft { background: #8ec5ff; color: #0a0a0a; font: 700 11px 'JetBrains Mono', monospace; padding: 4px 8px; }
</style>
