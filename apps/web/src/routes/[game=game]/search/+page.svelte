<!--
  Search & Ask, as the mockup (ZZZ-Search-Ask.dc.html): one box. Instant results (grouped, from the synced
  data) show as you search; Ask sends the question to the model with the engine's tools when AI assist is
  on, and the answer lists the tools it called so every number can be traced.
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { MetaLine } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	let text = $state('');
	$effect.pre(() => {
		text = data.q;
	});
	const EXAMPLES = ['Which of my teams is best for Deadly Assault?', 'Should I pull for the current banner?', 'What are my odds with 120 pulls?'];
	interface Answer { text?: string; tools?: { name: string; error: string | null }[]; model?: string; error?: string }
	let answer = $state<Answer | null>(null);
	let busy = $state(false);
	/** Enter in the box searches; the Ask button (or a "Try" chip) also asks the model when AI is on. */
	async function ask(question: string) {
		text = question;
		goto(`?q=${encodeURIComponent(question)}`, { replace: true });
		if (!data.ai || !question.trim()) return;
		busy = true;
		answer = {};
		try {
			const res = await fetch('/api/ai/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question, history: [], game: data.game }) });
			const body = await res.json().catch(() => ({}));
			answer = res.ok ? { text: body.text, tools: body.tools, model: body.model } : { error: body.message ?? `Error ${res.status}` };
		} catch (e) {
			answer = { error: String(e) };
		} finally {
			busy = false;
		}
	}
	const link = (href: string, external?: boolean) => (external ? href : `${data.base}/${href}`);
</script>

<header>
	<MetaLine meta={data.meta} />
	<h1 class="zz-h1" style="margin-top: 4px">Search &amp; Ask</h1>
	<p class="zz-lead" style="max-width: 820px">Type to search everything in the app; ask a question to get an answer from your data, the synced sources and the engine{data.ai ? '' : ' (asking needs AI assist, which is off)'}.</p>
</header>

<section class="zz-card" aria-label="Ask or search">
	<form method="GET" class="col" onsubmit={(e) => { e.preventDefault(); goto(`?q=${encodeURIComponent(text)}`); }}>
		<label class="zz-monos" for="sa-q">ASK OR SEARCH</label>
		<div class="zz-row" style="gap: 8px">
			<input id="sa-q" class="zz-input big" name="q" bind:value={text} placeholder="An agent, item, event — or a question" autocomplete="off" />
			{#if data.ai}<button class="zz-btn on askb" type="button" disabled={busy} onclick={() => ask(text)}>Ask</button>{/if}
			<button class="zz-btn askb">Search</button>
		</div>
	</form>
	{#if data.ai}
		<span class="zz-monos" style="display: block; margin: 14px 0 6px">TRY</span>
		<div class="zz-row" style="gap: 6px; flex-wrap: wrap">{#each EXAMPLES as ex, i (ex)}<button class="zz-btn" class:on={i === 0} type="button" onclick={() => ask(ex)}>{ex}</button>{/each}</div>
	{/if}
</section>

<div class="zz-cols" style="gap: 16px; align-items: flex-start">
	{#if answer}
		<section class="zz-card ans" style="flex: 1.4 1 520px" aria-live="polite" aria-labelledby="ans-h">
			<div class="zz-between" style="align-items: flex-start"><h2 id="ans-h" class="zz-h2s">Answer</h2><span class="zz-tag" style="background: #8ec5ff; color: #0a0a0a">AI{answer.model ? ` · ${answer.model.toUpperCase()}` : ''}</span></div>
			{#if busy}<p class="zz-sub">Thinking…</p>
			{:else if answer.error}<p class="zz-orange" role="alert">{answer.error}</p>
			{:else}
				<p class="a">{answer.text}</p>
				<span class="zz-monos">TOOLS USED: {answer.tools?.length ? answer.tools.map((x) => x.name + (x.error ? ' (failed)' : '')).join(', ').toUpperCase() : 'NONE — NO NUMBERS ABOVE COME FROM YOUR DATA'}</span>
			{/if}
		</section>
	{/if}
	<section class="zz-card" style="flex: 1 1 420px" aria-labelledby="res-h">
		<h2 id="res-h" class="zz-h2s">Instant results</h2>
		<span class="zz-monos">{data.q ? `FOR “${data.q.toUpperCase()}” · WORKS WITH AI OFF` : 'TYPE TO SEARCH AGENTS, ITEMS, LORE, STORY, GUIDES AND NEWS'}</span>
		{#each data.groups as g (g.label)}
			<span class="zz-monob zz-lime grp">{g.label.toUpperCase()}</span>
			{#each g.items as it (it.title + it.href)}
				<a class="res" href={link(it.href, 'external' in it && it.external === true)} rel={'external' in it ? 'noreferrer' : undefined}>
					<span class="grow"><span>{it.title}</span>{#if 'snippet' in it && it.snippet && it.snippet !== it.title}<span class="snip">{it.snippet}</span>{/if}</span>
					<span class="zz-monos">{it.meta}</span>
				</a>
			{/each}
		{:else}
			{#if data.q}<p class="zz-sub" style="margin: 12px 0 0">Nothing matches “{data.q}”.</p>{/if}
		{/each}
	</section>
</div>

<style>
	.col { display: flex; flex-direction: column; gap: 6px; margin: 0; }
	.big { flex: 1; min-height: 50px; font-size: 16px; border: 2px solid #d4f34a; }
	.askb { min-height: 50px; padding: 0 18px; }
	.ans { border: 1px solid #d4f34a; display: flex; flex-direction: column; gap: 10px; }
	.a { white-space: pre-wrap; margin: 0; line-height: 1.55; color: #f1f1ec; }
	.grp { display: block; margin: 16px 0 4px; }
	.res { display: flex; justify-content: space-between; gap: 12px; padding: 10px 0; border-top: 1px solid #2c2c2c; color: #f1f1ec !important; text-decoration: none; font-size: 16px; align-items: baseline; }
	.res:hover .grow > span:first-child { color: #d4f34a; }
	.grow { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
	.snip { font-size: 13px; color: #a3a39c; }
</style>
