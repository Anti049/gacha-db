<!--
  Rule review (Phase 9.4): AI proposals from kit text, each with the quoted sentence and its source.
  Approve (optionally after editing points and reason), Reject, and Undo for the latest decision. Scores
  change only after an approval. Admins only (the page does not render it for members).
-->
<script lang="ts">
	import { stay } from '#lib/ui/stay.ts';
	import type { Action } from 'svelte/action';
	interface Proposal { id: number; kind: string; aName: string; bLabel: string; points: number; why: string; quote: string | null; url: string | null; model: string }
	let { proposals, last, enhance }: { proposals: Proposal[]; last: { id: number; status: string; label: string } | null; enhance: Action<HTMLFormElement> } = $props();
	let editing = $state<number | null>(null);
	let open = $state(true);
	const KIND = { synergy: 'Synergy', anti: 'Clash', tag: 'Kit tag', aa: 'Additional Ability' } as Record<string, string>;
</script>

<section class="zz-card review" aria-labelledby="review-h">
	<div class="row">
		<h2 id="review-h" class="zz-h2s">Rule review</h2>
		<span class="zz-monob zz-orange">{proposals.length} WAITING</span>
		<span class="grow"></span>
		<button class="zz-btn sm" type="button" onclick={() => (open = !open)} aria-expanded={open}>{open ? 'Hide' : 'Show'}</button>
	</div>
	<p class="dim">AI proposals from each patch's kit text and guides. Nothing affects scores until you approve it.</p>
	{#if open}
		{#each proposals as p (p.id)}
			<article class="p">
				<div class="grow col">
					<span class="zz-monos">{(KIND[p.kind] ?? p.kind).toUpperCase()}{p.url ? ' · SOURCE' : ''} · {p.model.toUpperCase()}</span>
					<strong>{p.aName} {p.kind === 'tag' || p.kind === 'aa' ? '·' : '×'} {p.bLabel}{#if p.kind === 'synergy' || p.kind === 'anti'} ({p.points > 0 ? '+' : '−'}{Math.abs(p.points)}){/if}</strong>
					<span class="why">{p.why}</span>
					{#if p.quote}<em class="quote">“{p.quote}”{#if p.url} <a class="zz-lime" href={p.url} rel="noreferrer" target="_blank">source</a>{/if}</em>{/if}
					{#if editing === p.id}
						<form method="POST" action="?/approveRule" use:stay class="row" onsubmit={() => (editing = null)}>
							<input type="hidden" name="id" value={p.id} />
							{#if p.kind === 'synergy' || p.kind === 'anti'}<label class="row dim">Points <input class="zz-input num" name="points" type="number" min="-20" max="20" value={p.points} /></label>{/if}
							<input class="zz-input grow" name="why" value={p.why} aria-label="Reason" />
							<button class="zz-btn ok">Approve</button>
							<button class="zz-btn" type="button" onclick={() => (editing = null)}>Cancel</button>
						</form>
					{/if}
				</div>
				{#if editing !== p.id}
					<div class="row acts">
						<form method="POST" action="?/approveRule" use:stay><input type="hidden" name="id" value={p.id} /><button class="zz-btn ok">Approve</button></form>
						<button class="zz-btn" type="button" onclick={() => (editing = p.id)}>Edit</button>
						<form method="POST" action="?/rejectRule" use:stay><input type="hidden" name="id" value={p.id} /><button class="zz-btn no">Reject</button></form>
					</div>
				{/if}
			</article>
		{:else}
			<p class="dim">Nothing to review. New agents' kits are read automatically when AI assist is on.</p>
		{/each}
		{#if last}<form method="POST" action="?/undoRule" use:stay><button class="zz-btn undo">{last.status === 'approved' ? 'Approved ✓' : 'Rejected'} · Undo</button></form>{/if}
	{/if}
</section>

<style>
	.review { display: flex; flex-direction: column; gap: 12px; }
	.row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin: 0; }
	.col { display: flex; flex-direction: column; gap: 4px; }
	.grow { flex: 1; min-width: 0; }
	.p { display: flex; gap: 12px; align-items: flex-start; padding: 12px 0; border-top: 1px solid #2c2c2c; flex-wrap: wrap; color: #f1f1ec; }
	.why { font-size: 14px; }
	.quote { font-size: 13px; color: #c9c9c2; }
	.dim { color: #a3a39c; font-size: 13px; margin: 0; }
	.num { width: 70px; }
	.zz-btn.sm { min-height: 30px; font-size: 11px; }
	/* The mockup's decision buttons: green Approve, orange-outlined Reject, green-outlined Undo. */
	.zz-btn.ok { background: #5ee0a6; border-color: #5ee0a6; color: #0a0a0a; font-weight: 700; }
	.zz-btn.no { border-color: #ff8a3d; color: #ff8a3d; }
	.zz-btn.undo { border-color: #5ee0a6; color: #5ee0a6; font-family: 'JetBrains Mono', monospace; }
</style>
