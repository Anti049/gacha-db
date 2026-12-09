<script lang="ts">
	import { page } from '$app/state';
	import AgentPage from '@gp/ui/pages/AgentPage.svelte';
	import { offlineEdits } from '#lib/edits.ts';
	let { data } = $props();
	// 12C: a wishlist change made offline shows at once, marked until the next Update sends it.
	const unsent = $derived(data.pending.has(`wishlist:${data.v.character.id}`));
</script>

{#if unsent}<p class="zz-sub unsent" role="status">Wishlist change not sent yet</p>{/if}
<AgentPage v={data.v} base={data.base} tab={page.url.searchParams.get('tab') ?? 'summary'} enhance={offlineEdits} />

<style>
	.unsent { margin: 12px 24px 0; color: #ff8a3d; font: 700 12px 'JetBrains Mono Variable', monospace; }
</style>
