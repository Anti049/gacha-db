<script lang="ts">
	import { page } from '$app/state';
	import RosterPage from '@gp/ui/pages/RosterPage.svelte';
	let { data } = $props();
</script>

<RosterPage cards={data.cards} query={new URLSearchParams(page.url.search)} base={data.base} meta={data.meta} />
