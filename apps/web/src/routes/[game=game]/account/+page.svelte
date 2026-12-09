<!--
  Your account over time, as the mockup (ZZZ-Your-account-over-time.dc.html): stacked monthly Polychrome
  income by source with totals on top, the legend and a one-line read of the running month; pull statistics
  tiles; the read-only share link (copy, revoke or make one); the optional achievement checklist.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { MetaLine } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	let copied = $state(false);
	const BAR_H = 200;
	async function copy(text: string) {
		await navigator.clipboard.writeText(text);
		copied = true;
		setTimeout(() => (copied = false), 1500);
	}
	const s = $derived(data.stats);
	const luck = $derived(
		s.recentPity !== null && s.avgPity !== null && s.sRanks > 5
			? `Luck over time: your last 5 S-ranks averaged pity ${s.recentPity}, ${s.recentPity < s.avgPity ? 'better than' : s.recentPity > s.avgPity ? 'worse than' : 'the same as'} your overall ${s.avgPity}.`
			: null,
	);
</script>

<header>
	<MetaLine meta={data.meta} />
	<h1 class="zz-h1" style="margin-top: 4px">Your account over time</h1>
	<p class="zz-lead" style="max-width: 820px">Income from HoYoLAB's ledger, pull statistics from your pull history, and the read-only link you can share.</p>
</header>

<section class="zz-card" aria-labelledby="inc-h">
	<div class="zz-titlerow split"><h2 id="inc-h" class="zz-h2s">Polychrome income by month</h2><span class="zz-monol">HOYOLAB LEDGER · BY SOURCE</span></div>
	{#if data.months.length}
		<div class="chart" role="img" aria-label="Polychromes earned per month, split by source">
			{#each data.months as m (m.month)}
				<div class="mcol">
					<span class="tot">{m.total.toLocaleString('en-US')}</span>
					<div class="stack" style="height: {BAR_H}px">
						<!-- Stacked from the bottom: daily activity first, as in the legend. -->
						{#each m.parts.filter((p) => p.value > 0) as p (p.key)}<span title="{p.label}: {p.value.toLocaleString('en-US')}" style="height: {(p.value / data.max) * BAR_H}px; background: {p.color}"></span>{/each}
					</div>
					<span class="mon">{m.label}</span>
				</div>
			{/each}
		</div>
		<div class="legend">{#each data.legend as l (l.label)}<span><i style="background: {l.color}"></i>{l.label}</span>{/each}</div>
		{#if data.summary}<p class="note">{data.summary}</p>{/if}
	{:else}
		<p class="zz-sub" style="margin: 12px 0 0">No ledger yet: sign in with HoYoLAB on Accounts and the daily ledger job reads every month HoYoLAB keeps.</p>
	{/if}
</section>

<div class="zz-cols" style="gap: 16px; align-items: flex-start">
	<section class="zz-card" style="flex: 1.6 1 520px" aria-labelledby="pull-h">
		<div class="zz-titlerow split"><h2 id="pull-h" class="zz-h2s">Pull statistics</h2><span class="zz-monol">FROM YOUR PULL HISTORY</span></div>
		<div class="tiles">
			<div class="tile"><span>50/50 WON</span><b>{s.fifty.rate === null ? '—' : `${s.fifty.rate}%`}</b></div>
			<div class="tile"><span>AVG PITY</span><b>{s.avgPity ?? '—'}</b></div>
			<div class="tile"><span>S-RANKS</span><b>{s.sRanks}</b></div>
			<div class="tile"><span>PULLS LOGGED</span><b>{s.pulls.toLocaleString('en-US')}</b></div>
		</div>
		<p class="note">{luck ?? (s.pulls ? `${s.fifty.won} won and ${s.fifty.lost} lost 50/50s so far.` : 'Import your signal history on Pulls & resources to fill these in.')}</p>
	</section>

	<div class="col" style="flex: 1 1 360px">
		<section class="zz-card" aria-labelledby="share-h">
			<div class="zz-titlerow split"><h2 id="share-h" class="zz-h2s">Share link</h2><span class="zz-monol">READ-ONLY · REVOCABLE</span></div>
			{#if data.share}
				<input class="zz-input url" readonly value={data.share.url} aria-label="Share link" onfocus={(e) => e.currentTarget.select()} />
				<p class="zz-sub small">Shows roster and builds only; no accounts, alerts or AI.</p>
				<div class="zz-row" style="gap: 8px">
					<button class="zz-btn" type="button" onclick={() => data.share && copy(data.share.url)}>{copied ? 'Copied' : 'Copy'}</button>
					<form method="POST" action="?/revoke" use:enhance><button class="zz-btn">Revoke</button></form>
				</div>
			{:else}
				<p class="zz-sub small">A link anyone can open to see this profile's roster and builds, without signing in. It never shows accounts, alerts or AI.</p>
				<form method="POST" action="?/share" use:enhance><button class="zz-btn on">Make a link</button></form>
			{/if}
		</section>

		<section class="zz-card" aria-labelledby="ach-h">
			<div class="zz-titlerow split"><h2 id="ach-h" class="zz-h2s">Achievements</h2><span class="zz-monol">OPTIONAL · {data.achOn ? 'ON' : 'OFF'}</span></div>
			{#if !data.achOn}
				<p class="zz-sub small">A checklist from the wiki that you tick yourself. Off by default because it is manual data.</p>
				<form method="POST" action="?/achievements" use:enhance><input type="hidden" name="on" value="1" /><button class="zz-btn wide">Turn on</button></form>
			{:else if data.achievements && data.achievements.total}
				{@const a = data.achievements}
				<p class="zz-sub small">{a.done} of {a.total} ticked. The list comes from the ZZZ wiki (CC BY-SA) and refreshes weekly.</p>
				<nav class="zz-row" style="gap: 6px; flex-wrap: wrap" aria-label="Categories">
					{#each a.categories as c (c.name)}<a class="zz-btn" class:on={a.category === c.name} href="?cat={encodeURIComponent(c.name)}">{c.name} {c.done}/{c.total}</a>{/each}
				</nav>
				<ul class="ach">
					{#each a.items as it (it.id)}
						<li>
							<form method="POST" action="?/tick" use:enhance>
								<input type="hidden" name="id" value={it.id} /><input type="hidden" name="done" value={it.done ? '0' : '1'} />
								<button class="box" class:on={it.done} aria-pressed={it.done} aria-label="{it.done ? 'Untick' : 'Tick'} {it.name}">{it.done ? '✓' : ''}</button>
							</form>
							<span><b>{it.name}</b>{#if it.rank}<span class="zz-monos"> · {it.rank.toUpperCase()}</span>{/if}{#if it.description}<span class="zz-sub" style="display: block; font-size: 12px">{it.description}</span>{/if}</span>
						</li>
					{/each}
				</ul>
				<form method="POST" action="?/achievements" use:enhance><input type="hidden" name="on" value="0" /><button class="zz-btn">Turn off</button></form>
			{:else}
				<p class="zz-sub small">Turned on: the list arrives with the next weekly wiki run (Tuesday morning), or an admin can run the achievements job now.</p>
				<form method="POST" action="?/achievements" use:enhance><input type="hidden" name="on" value="0" /><button class="zz-btn">Turn off</button></form>
			{/if}
		</section>
	</div>
</div>

<style>
	.col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
	.chart { display: flex; gap: 6%; align-items: flex-end; padding: 20px 2% 0; }
	.mcol { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 8px; }
	.stack { width: 100%; display: flex; flex-direction: column-reverse; justify-content: flex-start; }
	.stack span { display: block; width: 100%; }
	.tot, .mon { font: 600 12px 'JetBrains Mono', monospace; color: #f1f1ec; }
	.legend { display: flex; gap: 14px; flex-wrap: wrap; margin-top: 18px; font-size: 13px; color: #f1f1ec; }
	.legend i { display: inline-block; width: 10px; height: 10px; margin-right: 6px; }
	.note { margin: 10px 0 0; font-size: 14px; color: #f1f1ec; }
	.tiles { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 16px; }
	.tile { border: 1px solid #2c2c2c; background: #0f0f0f; padding: 12px 14px; min-width: 130px; display: flex; flex-direction: column; gap: 6px; }
	.tile span { font: 600 10px 'JetBrains Mono', monospace; color: #a3a39c; }
	.tile b { font: 400 30px/1 Anton, sans-serif; color: #d4f34a; }
	.url { width: 100%; margin-top: 14px; font-family: 'JetBrains Mono', monospace; }
	.small { font-size: 13px; margin: 12px 0; }
	.ach { list-style: none; padding: 0; margin: 12px 0; display: flex; flex-direction: column; gap: 8px; max-height: 360px; overflow: auto; }
	.ach li { display: flex; gap: 10px; align-items: flex-start; font-size: 14px; color: #f1f1ec; }
	.box { width: 22px; height: 22px; border: 1px solid #555; background: #0f0f0f; color: #0a0a0a; font-weight: 800; cursor: pointer; padding: 0; }
	.box.on { background: #d4f34a; border-color: #d4f34a; }
</style>
