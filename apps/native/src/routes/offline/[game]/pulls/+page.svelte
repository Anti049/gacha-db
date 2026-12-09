<script lang="ts">
	import { page } from '$app/state';
	import PullsPage from '@gp/ui/pages/PullsPage.svelte';
	import { offlineEdits } from '#lib/edits.ts';
	let { data } = $props();
</script>

{#if data.pulls}
	<PullsPage {...data.pulls} base={data.base} query={new URLSearchParams(page.url.search)} meta={data.meta} enhance={offlineEdits} />
{:else}
	<p class="zz-sub">This copy has no Pulls data yet: update it once while your server is reachable.</p>
{/if}
