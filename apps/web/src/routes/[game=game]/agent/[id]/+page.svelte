<!-- Agent page: the shared page, with the tab from the URL (?tab=). -->
<script lang="ts">
	import { stay } from '#lib/ui/stay.ts';
	import { page } from '$app/state';
	import AgentPage from '@gp/ui/pages/AgentPage.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<AgentPage v={data.v} hub={data.hub} isAdmin={data.user?.role === 'admin'} base={data.base} tab={page.url.searchParams.get('tab') ?? 'summary'} enhance={stay} />
