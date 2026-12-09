<script lang="ts">
	import { page } from '$app/state';
	import AgentPage from '@gp/ui/pages/AgentPage.svelte';
	import { needsServer } from '#lib/blocked.ts';
	let { data } = $props();
</script>

<AgentPage v={data.v} base={data.base} tab={page.url.searchParams.get('tab') ?? 'summary'} enhance={needsServer} />
