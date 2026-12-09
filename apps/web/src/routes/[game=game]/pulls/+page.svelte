<!-- Pulls & Resources: the shared page with this request's query (target, W-Engine toggle, plan tab), and
     "Ask your roster" below it when AI assist is on. -->
<script lang="ts">
	import { stay } from '#lib/ui/stay.ts';
	import { page } from '$app/state';
	import AskBox from '#lib/ui/ai/AskBox.svelte';
	import PullsPage from '@gp/ui/pages/PullsPage.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

{#if data.rules}
	<PullsPage
		v={data.v}
		rules={data.rules}
		base={data.base}
		query={new URLSearchParams(page.url.search)}
		meta={data.meta}
		target={data.target}
		choices={data.choices}
		mats={data.mats}
		farm={data.farm}
		recurring={data.recurring}
		income={data.income}
		earned={data.earned}
		enhance={stay}
	/>
{/if}
<!-- Phase 9D.4: the longer view (income ledger, pull statistics, share link) lives on its own page. -->
<div><a class="zz-btn" href="{data.base}/account">Your account over time →</a></div>
{#if data.ai}<AskBox game={data.game} placeholder="e.g. What are my odds of getting the next banner agent with 120 pulls?" />{/if}
