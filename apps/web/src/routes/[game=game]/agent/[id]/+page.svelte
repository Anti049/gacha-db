<!-- Agent page: the shared page, with the tab from the URL (?tab=). -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import AgentPage from '@gp/ui/pages/AgentPage.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<AgentPage v={data.v} hub={data.hub} isAdmin={data.user?.role === 'admin'} base={data.base} tab={page.url.searchParams.get('tab') ?? 'summary'} {enhance} />
