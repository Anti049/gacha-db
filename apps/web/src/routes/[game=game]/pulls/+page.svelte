<script lang="ts">
	import { enhance } from '$app/forms';
	import AskBox from '#lib/ui/ai/AskBox.svelte';
	import PullsPage from '@gp/ui/pages/PullsPage.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

{#if data.rules}<PullsPage v={data.v} rules={data.rules} base={data.base} {enhance} />{/if}
{#if data.ai}<div class="ask"><AskBox game={data.game} placeholder="e.g. What are my odds of getting the next banner agent with 120 pulls?" /></div>{/if}

<style>
	.ask { margin-top: 12px; }
</style>
