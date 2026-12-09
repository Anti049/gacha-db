<!--
  "Ask your roster" (Phase 9.6): a small chat. Each answer lists the tools the model called, so every
  number can be traced to the engine. Hidden entirely when AI is off (the page does not render it).
-->
<script lang="ts">
	let { game, placeholder = 'e.g. Which of my teams is best for Deadly Assault?' }: { game: string; placeholder?: string } = $props();
	interface Turn { q: string; a?: string; tools?: { name: string; error: string | null }[]; model?: string; error?: string }
	let turns = $state<Turn[]>([]);
	let question = $state('');
	let busy = $state(false);

	async function ask(e: SubmitEvent) {
		e.preventDefault();
		const q = question.trim();
		if (!q || busy) return;
		busy = true;
		question = '';
		const turn: Turn = { q };
		turns.push(turn);
		// Earlier answered turns give the model context for follow-ups.
		const history = turns.slice(0, -1).flatMap((t) => (t.a ? [{ role: 'user', content: t.q }, { role: 'assistant', content: t.a }] : []));
		try {
			const res = await fetch('/api/ai/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: q, history, game }) });
			const body = await res.json().catch(() => ({}));
			const last = turns[turns.length - 1] as Turn;
			if (res.ok) Object.assign(last, { a: body.text, tools: body.tools, model: body.model });
			else last.error = body.message ?? `Error ${res.status}`;
		} catch (err) {
			(turns[turns.length - 1] as Turn).error = String(err);
		} finally {
			busy = false;
		}
	}
</script>

<section class="card ask" aria-labelledby="ask-h">
	<h2 id="ask-h" class="display h2">Ask your roster <span class="ai-tag">AI</span></h2>
	{#each turns as t, i (i)}
		<div class="turn">
			<p class="q">{t.q}</p>
			{#if t.error}<p class="err" role="alert">{t.error}</p>
			{:else if t.a}
				<p class="a">{t.a}</p>
				<p class="small muted">Tools used: {t.tools?.length ? t.tools.map((x) => x.name + (x.error ? ' (failed)' : '')).join(', ') : 'none (so no numbers above come from your data)'} · {t.model}</p>
			{:else}<p class="small muted" aria-live="polite">Thinking…</p>{/if}
		</div>
	{/each}
	<form class="row" onsubmit={ask}>
		<input class="input grow" bind:value={question} {placeholder} aria-label="Question about your roster" maxlength="2000" />
		<button class="btn" disabled={busy}>Ask</button>
	</form>
	<p class="small muted">Answers come from the planner's own numbers; the model only explains them.</p>
</section>

<style>
	.ask { padding: 16px; display: flex; flex-direction: column; gap: 10px; }
	.h2 { font-size: 1.3rem; margin: 0; }
	.turn { border-left: 2px solid var(--line); padding-left: 10px; display: flex; flex-direction: column; gap: 4px; }
	.q { font-weight: 600; margin: 0; }
	.a { white-space: pre-wrap; margin: 0; line-height: 1.5; }
	.row { display: flex; gap: 8px; }
	.grow { flex: 1; }
	.small { font-size: 0.78rem; margin: 0; }
	.muted { color: var(--muted); }
	.err { color: var(--bad); margin: 0; }
	.ai-tag { font-family: var(--font-mono, monospace); font-size: 0.7rem; padding: 1px 6px; border: 1px solid var(--accent); color: var(--accent); border-radius: 4px; vertical-align: middle; }
</style>
