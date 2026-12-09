<script lang="ts">
	import TeamPage from '@gp/ui/pages/TeamPage.svelte';
	import { needsServer } from '#lib/blocked.ts';
	let { data } = $props();
</script>

<TeamPage v={data.v} saved={data.saved} bangboo={data.bangboo} base={data.base} initial={data.initial} meta={data.meta} enhance={needsServer} />
