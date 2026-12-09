<!--
  Endgame archive, as the mockup (ZZZ-Endgame-archive.dc.html): the list of cycles on the left (current ones
  marked in lime, your result on the right of each), the selected cycle's stage page (buff and days left, one
  row per stage with its enemies, weaknesses and your squad) and what people cleared with during the cycle.
-->
<script lang="ts">
	import { MetaLine } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const base = $derived(data.base);
	const s = $derived(data.selected);
</script>

<header>
	<MetaLine meta={data.meta} />
	<h1 class="zz-h1" style="margin-top: 4px">Endgame archive</h1>
	<p class="zz-lead" style="max-width: 820px">Every Shiyu Defense and Deadly Assault cycle since your first sync: bosses, buffs, weaknesses, the teams people cleared with, and your own result. The current cycle has a stage page.</p>
</header>

<div class="zz-cols" style="gap: 16px; align-items: flex-start">
	<nav class="zz-card list" aria-label="Cycles">
		{#each data.cycles as c (c.key)}
			<a class="cy" class:cur={c.current} class:on={s?.key === c.key} aria-current={s?.key === c.key ? 'page' : undefined} href="?cycle={encodeURIComponent(c.key)}">
				<span class="grow"><b>{c.title}</b><span class="zz-monos" style="display: block">{c.first ? 'First synced cycle' : c.dates}</span></span>
				{#if c.result}<span class="res" class:zz-lime={c.current}>{c.result}</span>{/if}
			</a>
		{:else}
			<p class="zz-sub" style="margin: 0">No cycles yet: the archive starts with the next usage sync (every six hours).</p>
		{/each}
	</nav>

	{#if s}
		<div class="col" style="flex: 1 1 620px">
			<section class="zz-card" aria-labelledby="stage-h">
				<div class="zz-titlerow split"><h2 id="stage-h" class="zz-h2s">{s.title}</h2><span class="zz-monol">{s.closed ? 'ARCHIVED' : 'STAGE PAGE'}</span></div>
				<div class="zz-row" style="gap: 8px; flex-wrap: wrap; margin-top: 10px">
					{#if s.buff}<span class="zz-tag" style="background: #8ec5ff; color: #0a0a0a; white-space: normal">BUFF: {s.buff}</span>{/if}
					{#if s.endsIn !== null}<span class="zz-tag solid">ENDS IN {s.endsIn} {s.endsIn === 1 ? 'DAY' : 'DAYS'}</span>{/if}
					{#if s.estimate}<span class="zz-tag out zz-dim">DATES ESTIMATED UNTIL AN ACCOUNT SYNCS</span>{/if}
				</div>
				{#each s.stages as st (st.code)}
					<div class="st">
						<span class="code">{st.code}</span>
						<span class="grow">
							{#if st.enemyId}<a class="nm" href="{base}/database/enemies/{st.enemyId}">{st.name}</a>{:else}<b class="nm">{st.name}</b>{/if}
							<span class="zz-sub" style="display: block; font-size: 13px">{st.weak.length ? `Weak to ${st.weak.join(', ')}` : 'Weaknesses not listed'}{st.resist.length ? ` · resists ${st.resist.join(', ')}` : ''}</span>
						</span>
						<span class="mine">
							{#if st.squad}
								<a href="{base}/team?ids={st.squadIds.join(',')}">{st.squad.join(' · ')}</a>
								{#if st.score !== null}<span class="zz-monob zz-lime" style="display: block">YOUR SCORE {st.score}</span>{:else if st.pastScore !== null}<span class="zz-monob zz-lime" style="display: block">YOU SCORED {st.pastScore.toLocaleString('en-US')}</span>{/if}
							{:else}<span class="zz-sub">No squad from your roster</span>{/if}
						</span>
					</div>
				{:else}
					<p class="zz-sub" style="margin: 14px 0 0">No stages recorded for this cycle: usage stats from zzz-build fill them in while a cycle runs.</p>
				{/each}
				{#if s.teamIds.length && !s.closed}<a class="zz-monob zz-lime" style="display: inline-block; margin-top: 14px" href="{base}/team?ids={s.teamIds.join(',')}">OPEN IN TEAM BUILDER →</a>{/if}
			</section>

			<section class="zz-card" aria-labelledby="top-h">
				<div class="zz-titlerow split"><h2 id="top-h" class="zz-h2s">What people cleared with</h2><span class="zz-monol">ZZZ-BUILD USAGE {s.closed ? 'DURING THE CYCLE' : 'THIS CYCLE'}</span></div>
				<ul class="top">
					{#each s.top as tm (tm.names.join('+'))}<li>{tm.names.join(' · ')} · {tm.appearance}% of clears <span class="zz-monos">({tm.stage})</span></li>{:else}<li class="zz-sub">No usage stats were taken while this cycle ran.</li>{/each}
				</ul>
			</section>
		</div>
	{/if}
</div>

<style>
	.col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
	.grow { flex: 1; min-width: 0; }
	.list { flex: 0 1 400px; display: flex; flex-direction: column; gap: 2px; padding: 12px; }
	.cy { display: flex; gap: 12px; align-items: flex-start; padding: 10px 12px; border-left: 3px solid transparent; color: #f1f1ec !important; text-decoration: none; font-size: 15px; }
	.cy.cur { border-left-color: #d4f34a; }
	.cy.on { background: #232323; }
	.cy:hover { background: #1f1f1f; }
	.res { font: 600 12px 'JetBrains Mono', monospace; color: #c9c9c2; max-width: 150px; text-align: right; }
	.st { display: flex; gap: 18px; align-items: center; padding: 16px 0; border-bottom: 1px solid #2c2c2c; }
	.code { font: 400 30px/1 Anton, sans-serif; color: #f1f1ec; min-width: 64px; }
	.nm { font: 700 16px Archivo, sans-serif; color: #f1f1ec !important; text-decoration: none; }
	.mine { flex: 0 1 300px; font-size: 14px; }
	.mine a { color: #f1f1ec !important; text-decoration: none; }
	.top { margin: 12px 0 0; padding-left: 18px; display: flex; flex-direction: column; gap: 10px; color: #f1f1ec; font-size: 14px; }
</style>
