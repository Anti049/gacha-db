<!--
  Rule review (Phase 9.4): AI proposals from kit text, each with the quoted sentence and its source.
  Approve (optionally after editing points and reason), Reject, and Undo for the latest decision. Scores
  change only after an approval. Admins only (the page does not render it for members).
-->
<script lang="ts">
	import type { Action } from 'svelte/action';
	interface Proposal { id: number; kind: string; aName: string; bLabel: string; points: number; why: string; quote: string | null; url: string | null; model: string }
	let { proposals, last, enhance }: { proposals: Proposal[]; last: { id: number; status: string; label: string } | null; enhance: Action<HTMLFormElement> } = $props();
	let editing = $state<number | null>(null);
	let open = $state(true);
	const KIND = { synergy: 'Synergy', anti: 'Clash', tag: 'Kit tag', aa: 'Additional Ability' } as Record<string, string>;
</script>

<section class="card review" aria-labelledby="review-h">
	<div class="row">
		<h2 id="review-h" class="display h2 grow">Rule review <span class="ai-tag">AI</span> <span class="muted small">({proposals.length} waiting)</span></h2>
		{#if last}<form method="POST" action="?/undoRule" use:enhance><button class="btn btn-ghost small">Undo last ({last.status})</button></form>{/if}
		<button class="btn btn-ghost small" type="button" onclick={() => (open = !open)} aria-expanded={open}>{open ? 'Hide' : 'Show'}</button>
	</div>
	{#if open}
		{#each proposals as p (p.id)}
			<article class="p card-2">
				<div class="row">
					<span class="tag">{KIND[p.kind] ?? p.kind}</span>
					<strong class="grow">{p.aName} {p.kind === 'tag' || p.kind === 'aa' ? '·' : '+'} {p.bLabel}</strong>
					{#if p.kind === 'synergy' || p.kind === 'anti'}<span class="mono" class:bad={p.points < 0}>{p.points > 0 ? '+' : ''}{p.points}</span>{/if}
				</div>
				<p class="why">{p.why}</p>
				{#if p.quote}<blockquote>“{p.quote}”{#if p.url} <a class="link small" href={p.url} rel="noreferrer" target="_blank">source</a>{/if}</blockquote>{/if}
				{#if editing === p.id}
					<form method="POST" action="?/approveRule" use:enhance class="row" onsubmit={() => (editing = null)}>
						<input type="hidden" name="id" value={p.id} />
						{#if p.kind === 'synergy' || p.kind === 'anti'}<label class="row small">Points <input class="input num" name="points" type="number" min="-20" max="20" value={p.points} /></label>{/if}
						<input class="input grow" name="why" value={p.why} aria-label="Reason" />
						<button class="btn">Approve</button>
						<button class="btn btn-ghost" type="button" onclick={() => (editing = null)}>Cancel</button>
					</form>
				{:else}
					<div class="row">
						<form method="POST" action="?/approveRule" use:enhance><input type="hidden" name="id" value={p.id} /><button class="btn">Approve</button></form>
						<button class="btn btn-ghost" type="button" onclick={() => (editing = p.id)}>Edit</button>
						<form method="POST" action="?/rejectRule" use:enhance><input type="hidden" name="id" value={p.id} /><button class="btn btn-ghost">Reject</button></form>
						<span class="grow"></span><span class="small muted">{p.model}</span>
					</div>
				{/if}
			</article>
		{:else}
			<p class="muted">Nothing to review. New agents' kits are read automatically when AI assist is on.</p>
		{/each}
	{/if}
</section>

<style>
	.review { padding: 16px; display: flex; flex-direction: column; gap: 10px; }
	.h2 { font-size: 1.3rem; margin: 0; }
	.p { padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; }
	.row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
	.grow { flex: 1; }
	.why { margin: 0; font-size: 0.9rem; }
	blockquote { margin: 0; padding-left: 10px; border-left: 2px solid var(--accent); font-size: 0.85rem; color: var(--muted); font-style: italic; }
	.small { font-size: 0.78rem; }
	.muted { color: var(--muted); }
	.bad { color: var(--bad); }
	.num { width: 70px; }
	.ai-tag { font-family: var(--font-mono, monospace); font-size: 0.7rem; padding: 1px 6px; border: 1px solid var(--accent); color: var(--accent); border-radius: 4px; vertical-align: middle; }
</style>
