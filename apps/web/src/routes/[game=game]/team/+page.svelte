<!-- Team Builder, plus the Phase 9 AI panels when AI assist is on: a summary under the live score, the
     rule review queue (admins) and "Ask your roster". -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import AskBox from '#lib/ui/ai/AskBox.svelte';
	import RuleReview from '#lib/ui/ai/RuleReview.svelte';
	import TeamSummary from '#lib/ui/ai/TeamSummary.svelte';
	import TeamPage from '@gp/ui/pages/TeamPage.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<TeamPage v={data.v} saved={data.saved} bangboo={data.bangboo} base={data.base} initial={data.initial} meta={data.meta} {enhance}>
	{#snippet teamExtra(team)}
		{#if data.ai}<TeamSummary ids={team.ids} game={data.game} />{/if}
	{/snippet}
	{#snippet after()}
		<!-- The mockup puts Ask your roster first, Rule review beside it. -->
		{#if data.ai}<AskBox game={data.game} placeholder="e.g. What should I run on Shiyu 5-3 next phase?" />{/if}
		{#if data.review && (data.ai || data.review.proposals.length)}<RuleReview proposals={data.review.proposals} last={data.review.last} {enhance} />{/if}
	{/snippet}
</TeamPage>
