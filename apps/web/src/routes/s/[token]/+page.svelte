<!--
  Read-only share page: the same dark ZZZ look as the game pages, without the rail or search. One card per
  agent with level, Mindscape, W-Engine, disc sets and build score.
-->
<script lang="ts">
	import '@gp/ui/styles/zzz.css';
	import { Tile } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<svelte:head><title>{data.owner}'s roster · Gacha Planner</title><meta name="robots" content="noindex" /></svelte:head>

<main id="main" class="zz-main share">
	<span class="zz-monob zz-lime">GACHA PLANNER · READ-ONLY</span>
	<h1 class="zz-h1">{data.owner}'s roster</h1>
	<p class="zz-lead">{data.agents.length} agents with their builds. Shared from Gacha Planner; this page shows nothing else.</p>
	<div class="grid">
		{#each data.agents as a (a.id)}
			<article class="zz-card ag">
				<Tile name={a.name} src={a.iconUrl} attribute={a.attribute} size={56} />
				<div>
					<b class="nm">{a.name}</b>
					<span class="zz-monob zz-lime" style="display: block">M{a.rank} · LV {a.level ?? '?'}{a.score !== null ? ` · BUILD ${a.score}` : ''}</span>
					{#if a.weapon}<span class="ln">{a.weapon}</span>{/if}
					{#if a.sets}<span class="ln soft">{a.sets}</span>{/if}
				</div>
			</article>
		{:else}<p class="zz-sub">No agents on this roster yet.</p>{/each}
	</div>
</main>

<style>
	:global(body) { background: #141414; }
	.share { max-width: 1200px; margin: 0 auto; padding: 32px 24px; display: flex; flex-direction: column; gap: 12px; }
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 12px; margin-top: 12px; }
	.ag { display: flex; flex-direction: row; gap: 14px; align-items: flex-start; }
	.nm { font: 400 22px/1.1 Anton, sans-serif; color: #f1f1ec; text-transform: uppercase; }
	.ln { display: block; font-size: 13px; color: #f1f1ec; margin-top: 4px; }
	.soft { color: #c9c9c2; }
</style>
