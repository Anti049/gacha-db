<script lang="ts">
	import { goto } from '$app/navigation';
	let { data } = $props();
	let q = $state('');
	$effect(() => {
		q = data.q;
	});
</script>

<h1 class="zz-h1">Search</h1>
<form class="zz-search" role="search" onsubmit={(e) => { e.preventDefault(); goto(`?q=${encodeURIComponent(q)}`); }}>
	<input bind:value={q} placeholder="Agents, W-Engines, discs, materials…" aria-label="Search the offline copy" />
</form>
{#if data.q}
	<p class="zz-monos">{data.hits.length} RESULTS IN THE OFFLINE COPY</p>
	<ul class="hits">
		{#each data.hits as h (h.kind + h.id)}<li><a href="{data.base}/{h.href}"><b>{h.name}</b></a> <span class="zz-monos">{h.label}</span>{#if h.snippet}<span class="zz-sub" style="display: block; font-size: 13px">{h.snippet}</span>{/if}</li>{/each}
	</ul>
{/if}

<style>
	.hits { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 12px; }
</style>
