<script lang="ts">
	import TeamPage from '@gp/ui/pages/TeamPage.svelte';
	import { offlineEdits } from '#lib/edits.ts';
	let { data } = $props();
</script>

{#if data.unsent}
	<!-- 12C: saved-team changes made offline show at once, marked until the next Update sends them. -->
	<p class="zz-sub unsent" role="status">{data.unsent} team change{data.unsent === 1 ? '' : 's'} not sent yet</p>
{/if}
<TeamPage v={data.v} saved={data.saved} bangboo={data.bangboo} base={data.base} initial={data.initial} meta={data.meta} enhance={offlineEdits} />

<style>
	.unsent { margin: 12px 24px 0; color: #ff8a3d; font: 700 12px 'JetBrains Mono Variable', monospace; }
</style>
