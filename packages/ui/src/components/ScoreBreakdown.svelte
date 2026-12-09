<!-- Why a team scores what it does: each labelled part with its points, clashes marked with an icon and text. -->
<script lang="ts">
	let { parts }: { parts: { label: string; pts: number; kind: string }[] } = $props();
</script>

<ul class="parts">
	{#each parts as p (p.label)}
		<li class:anti={p.kind === 'anti'} class:meta={p.kind === 'meta'} class:syn={p.kind === 'synergy'}>
			<span>{#if p.kind === 'anti'}<span aria-hidden="true">⚠ </span><span class="sr-only">Clash: </span>{/if}{p.label}</span>
			<span class="mono pts">{p.pts > 0 ? '+' : ''}{p.pts}</span>
		</li>
	{/each}
</ul>

<style>
	.parts { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; font-size: 0.82rem; }
	li { display: flex; justify-content: space-between; gap: 12px; color: var(--muted); }
	.syn { color: var(--ink); }
	.meta { color: var(--link); }
	.anti { color: var(--bad); }
	.pts { font-weight: 700; }
</style>
