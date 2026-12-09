<!-- Agents: the shared page with this request's query (filters live in the URL). -->
<script lang="ts">
	import { page } from '$app/state';
	import RosterPage from '@gp/ui/pages/RosterPage.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<RosterPage cards={data.cards} query={new URLSearchParams(page.url.search)} base={data.base} meta={data.meta} />
