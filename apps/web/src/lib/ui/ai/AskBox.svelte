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

<section class="zz-card ask" aria-labelledby="ask-h">
	<h2 id="ask-h" class="zz-h2s">Ask your roster</h2>
	<form class="col" onsubmit={ask}>
		<label class="zz-monos" for="ask-q">QUESTION</label>
		<div class="row"><input id="ask-q" class="zz-input grow" bind:value={question} {placeholder} maxlength="2000" /><button class="zz-btn on" disabled={busy}>Ask</button></div>
	</form>
	{#each turns as t, i (i)}
		<div class="turn">
			<p class="q">{t.q}</p>
			{#if t.error}<p class="err" role="alert">{t.error}</p>
			{:else if t.a}
				<p class="a">{t.a}</p>
				<p class="zz-monos">ENGINE TOOLS CALLED · {t.tools?.length ? t.tools.map((x) => x.name + (x.error ? ' (failed)' : '')).join(', ') : 'none (no numbers above come from your data)'} · {t.model}</p>
			{:else}<p class="dim" aria-live="polite">Thinking…</p>{/if}
		</div>
	{/each}
	<p class="dim small">Answers come from the planner's own numbers; the model only explains them.</p>
</section>

<style>
	.ask { display: flex; flex-direction: column; gap: 12px; }
	.col { display: flex; flex-direction: column; gap: 6px; margin: 0; }
	.row { display: flex; gap: 8px; }
	.grow { flex: 1; }
	.turn { border-left: 3px solid #d4f34a; background: #0f0f0f; padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; }
	.q { font-weight: 700; margin: 0; color: #f1f1ec; }
	.a { white-space: pre-wrap; margin: 0; line-height: 1.5; color: #f1f1ec; }
	.zz-monos { margin: 0; }
	.dim { color: #a3a39c; margin: 0; }
	.small { font-size: 12px; }
	.err { color: #ff8a3d; margin: 0; }
</style>
