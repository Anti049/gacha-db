<!--
  Guides, as the mockup (ZZZ-Guides.dc.html): category filter (+ Write a guide for admins), then a card grid
  per category — label, title and status (WIKI, APPROVED, AI DRAFT, YOURS, EXTERNAL).
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { GUIDE_CATEGORIES, GUIDE_STATUS, guideHref } from '#lib/ui/guides.ts';
	import { MetaLine } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const cat = $derived(page.url.searchParams.get('cat') ?? 'all');
	const groups = $derived(GUIDE_CATEGORIES.filter(([k]) => cat === 'all' || k === cat).map(([k, l]) => ({ k, l, items: data.guides.filter((g) => g.category === k) })));
</script>

<header>
	<MetaLine meta={data.meta} />
	<h1 class="zz-h1" style="margin-top: 4px">Guides</h1>
	<p class="zz-lead" style="max-width: 820px">Basics, systems, activity strategies, and agent and team guides in one index. Wiki pages keep their attribution; external guides open on their site; admins can write their own.</p>
</header>

<nav class="zz-row" style="gap: 6px; flex-wrap: wrap" aria-label="Categories">
	<a class="zz-btn" class:on={cat === 'all'} href="?">All</a>
	{#each GUIDE_CATEGORIES as [k, l] (k)}<a class="zz-btn" class:on={cat === k} href="?cat={k}">{l}</a>{/each}
	{#if data.isAdmin}<a class="zz-btn" href="{data.base}/guides/new">+ Write a guide</a>{/if}
</nav>

{#each groups as g (g.k)}
	<section aria-labelledby="g-{g.k}" class="col">
		<h2 id="g-{g.k}" class="zz-h2s">{g.l}</h2>
		<div class="grid">
			{#each g.items as it (it.id)}
				{@const st = GUIDE_STATUS[it.status] ?? { label: it.status.toUpperCase(), color: '#C9C9C2' }}
				<a class="card" href={guideHref(data.base, it)} target={it.status === 'external' ? '_blank' : undefined} rel={it.status === 'external' ? 'noreferrer' : undefined}>
					<span class="zz-monos">{it.label}</span>
					<b>{it.title}</b>
					<span class="st" style="color: {st.color}">{st.label}</span>
				</a>
			{:else}
				<p class="zz-sub">Nothing here yet.</p>
			{/each}
		</div>
	</section>
{/each}

{#if data.isAdmin && data.proposals.length}
	<section class="zz-card" aria-labelledby="iv-h">
		<div class="zz-row" style="gap: 10px"><h2 id="iv-h" class="zz-h2s">Investment values to review</h2><span class="zz-monob zz-orange">{data.proposals.length} WAITING</span></div>
		<p class="zz-sub" style="margin: 0">Points a Mindscape or signature W-Engine adds to each endgame team using the agent, proposed by AI from the kit text. Pull advice treats them as estimates until approved.</p>
		{#each data.proposals as p (p.characterId + p.investment)}
			<div class="zz-line" style="gap: 12px; align-items: center; flex-wrap: wrap">
				<span style="flex: 1; min-width: 220px"><b style="color: #f1f1ec">{data.chars[p.characterId]?.name ?? p.characterId} {p.investment === 'W' ? 'signature W-Engine' : p.investment}</b><span class="zz-sub" style="display: block; font-size: 13px">{p.why} · {p.source}</span></span>
				<form method="POST" action="?/approveValue" use:enhance class="zz-row" style="gap: 6px">
					<input type="hidden" name="id" value={p.characterId} /><input type="hidden" name="investment" value={p.investment} />
					<input class="zz-input" name="gain" type="number" min="0" max="15" step="0.5" value={p.gain} aria-label="Gain per team" style="width: 80px" />
					<button class="zz-btn ok">Approve</button>
				</form>
				<form method="POST" action="?/rejectValue" use:enhance><input type="hidden" name="id" value={p.characterId} /><input type="hidden" name="investment" value={p.investment} /><button class="zz-btn no">Reject</button></form>
			</div>
		{/each}
	</section>
{/if}

<style>
	.zz-btn.ok { background: #5ee0a6; border-color: #5ee0a6; color: #0a0a0a; font-weight: 700; }
	.zz-btn.no { border-color: #ff8a3d; color: #ff8a3d; }
	.col { display: flex; flex-direction: column; gap: 14px; }
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
	.card { background: #161616; border: 1px solid #2c2c2c; padding: 16px; display: flex; flex-direction: column; gap: 6px; color: #f1f1ec !important; text-decoration: none; min-height: 100px; }
	.card:hover { border-color: #d4f34a; }
	.card b { font: 700 16px Archivo, sans-serif; line-height: 1.25; }
	.st { font: 700 11px 'JetBrains Mono', monospace; margin-top: auto; }
</style>
