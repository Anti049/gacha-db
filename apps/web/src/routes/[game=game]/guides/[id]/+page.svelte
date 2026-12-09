<!--
  One guide. Wiki guides show the wiki page's sections with its credit (CC BY-SA); drafts carry the
  "AI DRAFT · NEEDS REVIEW" bar until an admin approves or edits them; written guides show their author.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import SafeMarkdown from '#lib/ui/ai/SafeMarkdown.svelte';
	import { GUIDE_STATUS } from '#lib/ui/guides.ts';
	import { MetaLine } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	const g = $derived(data.g);
	const st = $derived(GUIDE_STATUS[g.status] ?? { label: g.status.toUpperCase(), color: '#C9C9C2' });
	let editing = $state(false);
	const agents = $derived(g.subjects.filter((id) => data.chars[id]));
</script>

<header>
	<MetaLine meta={data.meta} />
	<nav class="zz-monob" style="margin-top: 8px"><a class="zz-lime" href="{data.base}/guides">GUIDES</a> / {g.label}</nav>
	<h1 class="zz-h1" style="margin-top: 4px">{g.title}</h1>
	<div class="zz-row" style="gap: 10px; flex-wrap: wrap">
		<span class="zz-monob" style="color: {st.color}">{st.label}</span>
		{#each agents as id (id)}<a class="zz-tag out zz-lime" href="{data.base}/agent/{id}">{data.chars[id]?.name}</a>{/each}
		{#if data.author}<span class="zz-monos">BY {data.author.toUpperCase()}</span>{/if}
		{#if g.model}<span class="zz-monos">DRAFTED BY {g.model.toUpperCase()}</span>{/if}
	</div>
</header>

{#if g.status === 'draft'}
	<div class="bar">AI DRAFT · NEEDS REVIEW <span>Written by a model from the official kit text or the team's score parts; check it before trusting it.</span></div>
{/if}

<section class="zz-card body">
	{#if data.wiki}
		{#if data.wiki.summary}<p class="lead">{data.wiki.summary}</p>{/if}
		{#each data.wiki.sections as s (s.heading)}<h2 class="zz-h3">{s.heading}</h2><p class="txt">{s.text}</p>{/each}
		<span class="zz-monos">FROM THE ZZZ WIKI · <a href={data.wiki.url} target="_blank" rel="noreferrer" style="color: inherit; text-decoration: underline">{data.wiki.title.toUpperCase()}</a> · CC BY-SA 3.0</span>
	{:else if g.status === 'external'}
		<p class="txt">This guide is on another site. <a class="zz-lime" href={g.url} target="_blank" rel="noreferrer">Open it there →</a></p>
	{:else if g.body}
		<SafeMarkdown text={g.body} />
	{:else if g.url}
		<p class="txt"><a class="zz-lime" href={g.url} target="_blank" rel="noreferrer">Read it on the wiki →</a> (the page arrives with the next wiki sync).</p>
	{/if}
</section>

{#if data.isAdmin && g.status !== 'wiki' && g.status !== 'external'}
	<section class="zz-card" aria-label="Review">
		{#if editing}
			<form method="POST" action="?/save" use:enhance class="col" onsubmit={() => (editing = false)}>
				<label class="zz-monos" for="g-title">TITLE</label>
				<input id="g-title" class="zz-input" name="title" value={g.title} />
				<label class="zz-monos" for="g-body">TEXT (MARKDOWN: ## HEADINGS, - BULLETS, **BOLD**)</label>
				<textarea id="g-body" class="zz-input area" name="body">{g.body ?? ''}</textarea>
				<div class="zz-row" style="gap: 8px"><button class="zz-btn on">{g.status === 'draft' ? 'Save and approve' : 'Save'}</button><button class="zz-btn" type="button" onclick={() => (editing = false)}>Cancel</button></div>
			</form>
		{:else}
			<div class="zz-row" style="gap: 8px; flex-wrap: wrap">
				{#if g.status === 'draft'}<form method="POST" action="?/approve" use:enhance><button class="zz-btn ok">Approve</button></form>{/if}
				<button class="zz-btn" type="button" onclick={() => (editing = true)}>Edit</button>
				<form method="POST" action="?/delete" use:enhance><button class="zz-btn no">{g.status === 'draft' ? 'Reject' : 'Delete'}</button></form>
			</div>
		{/if}
		{#if form?.error}<p class="zz-orange" role="alert" style="margin: 0">{form.error}</p>{/if}
	</section>
{/if}

<style>
	.bar { background: #8ec5ff; color: #0a0a0a; padding: 8px 14px; font: 700 12px 'JetBrains Mono', monospace; display: flex; gap: 14px; flex-wrap: wrap; }
	.bar span { font: 500 13px Archivo, sans-serif; }
	.body { color: #f1f1ec; max-width: 880px; }
	.lead { font-size: 17px; margin: 0; line-height: 1.5; }
	.txt { margin: 0; white-space: pre-line; line-height: 1.55; font-size: 15px; }
	.col { display: flex; flex-direction: column; gap: 8px; margin: 0; }
	.area { min-height: 320px; font-family: 'JetBrains Mono', monospace; font-size: 13px; padding: 10px; }
	.zz-btn.ok { background: #5ee0a6; border-color: #5ee0a6; color: #0a0a0a; font-weight: 700; }
	.zz-btn.no { border-color: #ff8a3d; color: #ff8a3d; }
</style>
