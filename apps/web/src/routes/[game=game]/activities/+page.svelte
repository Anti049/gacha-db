<!--
  Activities, as the mockup (ZZZ-Activities.dc.html): the mode list on the left; the selected mode's name,
  kind and reset, then Your progress, Rewards and Your best teams, How it works (from the wiki, credited),
  and Strategy (guides first, then videos).
-->
<script lang="ts">
	import { MetaLine } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const name = (id: string) => data.chars[id]?.name ?? id;
</script>

<header>
	<MetaLine meta={data.meta} />
	<h1 class="zz-h1" style="margin-top: 4px">Activities</h1>
	<p class="zz-lead">Every mode in one place: what it is, when it resets, what it pays, how far you are, and your best teams for it.</p>
</header>

{#if !data.cur}
	<p class="zz-sub">No modes yet: they arrive with the weekly wiki sync.</p>
{:else}
	{@const cur = data.cur}
	<div class="zz-cols" style="gap: 16px; align-items: flex-start">
		<nav class="zz-card list" aria-label="Modes" style="flex: 0 1 340px">
			{#each data.list as a (a.id)}
				<a class="it" class:on={a.id === cur.id} aria-current={a.id === cur.id ? 'page' : undefined} href="?id={a.id}"><b>{a.name}</b><span class="zz-monos">{a.kind}</span></a>
			{/each}
		</nav>
		<div class="col" style="flex: 1 1 600px">
			<section class="zz-card">
				<h2 class="nm">{cur.name}</h2>
				<div class="zz-row" style="gap: 8px; flex-wrap: wrap"><span class="zz-tag solid">{cur.kind.toUpperCase()}</span>{#if cur.reset}<span class="ch">{cur.reset}</span>{/if}</div>
			</section>
			<div class="zz-cols" style="gap: 16px; align-items: stretch">
				<section class="zz-card" style="flex: 1 1 240px">
					<h3 class="zz-h3">Your progress</h3>
					<span class="zz-monos">FROM HOYOLAB WHERE REPORTED</span>
					{#if data.progress}<b class="zz-lime" style="font-size: 18px">{data.progress}</b>{:else}<span class="zz-sub" style="font-size: 14px">HoYoLAB does not report this mode{data.cur?.mode ? ', or no account is linked' : ''}.</span>{/if}
				</section>
				<section class="zz-card" style="flex: 1 1 240px">
					<div class="zz-between"><h3 class="zz-h3">Rewards</h3><span class="zz-monos">PER CYCLE</span></div>
					<span style="color: #f1f1ec; font-size: 14px">{cur.rewards ?? 'See the wiki page for the reward table.'}</span>
				</section>
				<section class="zz-card" style="flex: 1 1 260px">
					<div class="zz-between"><h3 class="zz-h3">Your best teams</h3><span class="zz-monos">ENGINE</span></div>
					{#if data.teams.length}
						<span style="color: #f1f1ec; font-size: 14px">{data.teams.map((tm) => tm.ids.map(name).join(' · ')).join(' / ')}</span>
						<a class="zz-monob zz-lime" href="{data.base}/team?ids={data.teams[0]?.ids.join(',')}">OPEN IN TEAM BUILDER →</a>
					{:else}<span class="zz-sub" style="font-size: 14px">{cur.mode ? 'Not enough owned agents yet.' : 'Any balanced team; this mode has no team picks.'}</span>{/if}
				</section>
			</div>
			<section class="zz-card">
				<div class="zz-between"><h3 class="zz-h3">How it works</h3><span class="zz-monos">WIKI + OFFICIAL NOTICES</span></div>
				<ul class="facts">{#each cur.facts as f (f)}<li>{f}</li>{/each}</ul>
				<span class="zz-monos">FROM THE ZZZ WIKI · <a href={cur.url} target="_blank" rel="noreferrer" style="color: inherit; text-decoration: underline">{cur.name.toUpperCase()}</a> · CC BY-SA</span>
			</section>
			<section class="zz-card">
				<div class="zz-between"><h3 class="zz-h3">Strategy</h3><span class="zz-monos">APPROVED GUIDES FIRST</span></div>
				{#each data.guides as g (g.id)}
					<a class="zz-line" href={g.status === 'external' && g.url ? g.url : `${data.base}/guides/${g.id}`} style="color: #f1f1ec; gap: 10px"><span class="zz-monos">{g.status.toUpperCase()}</span><b>{g.title}</b></a>
				{/each}
				{#each data.videos as v (v.id)}
					<a class="zz-line" href={v.url} target="_blank" rel="noreferrer" style="color: #f1f1ec; gap: 10px"><span class="zz-monos">VIDEO</span><span>{v.title}</span><span class="zz-monos" style="margin-left: auto">{v.channel ?? ''}</span></a>
				{/each}
				{#if !data.guides.length && !data.videos.length}<span class="zz-sub" style="font-size: 14px">No guides or videos for this mode yet.</span>{/if}
				<a class="zz-monob zz-lime" href="{data.base}/guides?cat=activities">ALL GUIDES FOR THIS MODE →</a>
			</section>
		</div>
	</div>
{/if}

<style>
	.col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
	.list { padding: 8px; gap: 2px; }
	.it { display: flex; flex-direction: column; gap: 3px; padding: 12px 14px; color: #f1f1ec !important; text-decoration: none; border-left: 3px solid transparent; font-size: 15px; }
	.it.on { border-left-color: #d4f34a; background: #232323; }
	.nm { margin: 0; font: 400 44px/1 Anton, sans-serif; text-transform: uppercase; color: #f1f1ec; }
	.ch { border: 1px solid #3a3a3a; padding: 4px 10px; font-size: 13px; color: #f1f1ec; }
	.facts { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 6px; color: #f1f1ec; font-size: 14px; line-height: 1.45; }
</style>
