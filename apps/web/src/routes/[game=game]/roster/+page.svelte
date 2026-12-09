<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import RosterPage from '@gp/ui/pages/RosterPage.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<RosterPage cards={data.cards} query={new URLSearchParams(page.url.search)} base={data.base} {enhance} />
