<!-- Team Builder, plus the Phase 9 AI panels when AI assist is on: a summary under the live score, the
     rule review queue (admins) and "Ask your roster". -->
<script lang="ts">
	import { stay } from '#lib/ui/stay.ts';
	import AskBox from '#lib/ui/ai/AskBox.svelte';
	import RuleReview from '#lib/ui/ai/RuleReview.svelte';
	import TeamSummary from '#lib/ui/ai/TeamSummary.svelte';
	import TeamGuide from '#lib/ui/TeamGuide.svelte';
	import TeamPage from '@gp/ui/pages/TeamPage.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<TeamPage v={data.v} saved={data.saved} bangboo={data.bangboo} base={data.base} initial={data.initial} meta={data.meta} enhance={stay}>
	{#snippet teamExtra(team)}
		{#if data.ai}<TeamSummary ids={team.ids} game={data.game} />{/if}
	{/snippet}
	{#snippet after()}
		<!-- The mockup puts Ask your roster first, Rule review beside it. -->
		{#if data.ai}<AskBox game={data.game} placeholder="e.g. What should I run on Shiyu 5-3 next phase?" />{/if}
		{#if data.review && (data.ai || data.review.proposals.length)}<RuleReview proposals={data.review.proposals} last={data.review.last} enhance={stay} />{/if}
	{/snippet}
	{#snippet guide(team)}<TeamGuide {team} chars={data.v.characters} base={data.base} />{/snippet}
</TeamPage>

<!-- Pull advice (Phase 9C): the wanted agents' options ranked by gain per expected pull. -->
{#if data.advice.rows.length}
	<section class="zz-card advice" aria-labelledby="adv-h">
		<div class="zz-between" style="align-items: baseline"><h2 id="adv-h" class="zz-h2s">Pull advice</h2><span class="zz-monos">COMPARE INVESTMENTS</span></div>
		<p class="zz-sub" style="margin: 0">For your wanted agents: {data.advice.asked.join(', ')}.</p>
		{#each data.advice.rows as r, i (r.label)}
			<div class="zz-line" style="align-items: center; gap: 12px">
				<span style="flex: 1"><b style="color: #f1f1ec">{r.label}</b><span class="zz-sub" style="display: block; font-size: 13px">+{r.gain} across {r.teams} {r.teams === 1 ? 'team' : 'teams'} · ~{r.expectedPulls} pulls{r.estimate ? ' · estimate' : ''}</span></span>
				<span class="rank" class:first={i === 0}>#{i + 1}</span>
			</div>
		{/each}
		<p class="zz-sub" style="margin: 0; font-size: 13px">Mindscape and W-Engine gains are estimates until their effects are read from the kit.</p>
	</section>
{/if}

<style>
	.advice { max-width: 460px; }
	.rank { font: 400 28px Anton, sans-serif; color: #a3a39c; }
	.rank.first { color: #d4f34a; }
</style>
