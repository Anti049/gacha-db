<!-- Roster card: portrait with rarity frame, Mindscape pip, tier, and wanted/planned badges. Rarity also shows
     as a letter so colour is never the only signal. -->
<script lang="ts">
	import type { CharacterCard } from '../data/views';
	import Icon from './Icon.svelte';
	let { c, href }: { c: CharacterCard; href: string } = $props();
</script>

<a {href} class="tile card" class:dim={!c.owned} aria-label="{c.name}, {c.rarity} rank {c.role}{c.owned ? `, Mindscape ${c.rank}` : ', not owned'}">
	<div class="top">
		<Icon src={c.iconUrl} name={c.name} rarity={c.rarity} size={64} />
		<div class="badges">
			<span class="tag" style="color:{c.rarity === 'S' ? 'var(--rank-s)' : 'var(--rank-a)'}">{c.rarity}</span>
			{#if c.tier}<span class="tag" style="color:var(--accent)">{c.tier}</span>{/if}
			{#if c.owned}<span class="tag" style="color:var(--ink)">M{c.rank}</span>{/if}
		</div>
	</div>
	<div class="name">{c.name}</div>
	<div class="meta">{c.attributeVariant ?? c.attribute} · {c.role}</div>
	<div class="flags">
		{#if c.wanted}<span class="tag" style="color:var(--bad)">★ Wanted</span>{/if}
		{#if c.planned}<span class="tag" style="color:var(--good)">Planned</span>{/if}
		{#if !c.released}<span class="tag" style="color:var(--warn)">Upcoming</span>{/if}
	</div>
</a>

<style>
	.tile { display: flex; flex-direction: column; gap: 4px; padding: 10px; text-decoration: none; color: inherit; transition: border-color 0.15s; }
	.tile:hover { border-color: var(--accent); }
	.dim { opacity: 0.62; }
	.top { display: flex; gap: 8px; align-items: flex-start; justify-content: space-between; }
	.badges { display: flex; flex-direction: column; gap: 4px; align-items: flex-end; }
	.name { font-weight: 700; font-size: 0.95rem; }
	.meta { font-size: 0.75rem; color: var(--muted); }
	.flags { display: flex; gap: 4px; flex-wrap: wrap; min-height: 18px; }
</style>
