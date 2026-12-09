<!--
  Patch Timeline, as the mockup (ZZZ-Patch-Timeline.dc.html): a column per version (past, now, next) with
  its agents, modes and events and its two phases; then the current version in detail.
-->
<script lang="ts">
	import { MetaLine } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const TOP: Record<string, string> = { past: '#2A2A2A', now: '#D4F34A', next: '#8EC5FF' };
	const TAG: Record<string, string> = { past: 'background: #2a2a2a; color: #f1f1ec', now: 'background: #d4f34a; color: #0a0a0a', next: 'background: #8ec5ff; color: #0a0a0a' };
	const cur = $derived(data.versions.find((v) => v.status === 'now') ?? null);
	const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
	const summary = (v: (typeof data.versions)[number]) => [...v.agents, ...v.reruns.map((r) => `${r} (rerun)`)].join(', ');
</script>

<header>
	<MetaLine meta={data.meta} />
	<h1 class="zz-h1" style="margin-top: 4px">Patch Timeline</h1>
	<p class="zz-lead" style="max-width: 820px">Every version on one line: phases, banners, new agents, new modes and events. Past versions come from banner and notice history; the next one from announcements{data.beta ? ', and from beta data since you opted in' : ''}.</p>
</header>

<section class="zz-card line" aria-label="Versions">
	{#each data.versions as v (v.version)}
		<div class="ver">
			<span class="top" style="background: {TOP[v.status]}"></span>
			<div class="zz-row" style="gap: 10px; align-items: flex-end"><span class="vn">{v.version}</span><span class="zz-tag" style="{TAG[v.status]}; margin-bottom: 6px">{v.status.toUpperCase()}</span></div>
			<span class="lbl">AGENTS</span>
			<span class="val">{summary(v) || (v.status === 'past' ? '(from history)' : 'From announcements')}</span>
			<span class="lbl">MODES &amp; EVENTS</span>
			<span class="val">{v.events.slice(0, 3).join(', ') || (v.status === 'next' ? `From announcements${data.beta ? '; beta details as they appear' : '; beta details if you opt in'}` : 'Events and banners from past notices')}{v.events.length > 3 ? ` +${v.events.length - 3} more` : ''}</span>
			<div class="ph"><span style="background: #4fa3ff"></span><span style="background: #e37cf7"></span></div>
			<span class="zz-monos">PHASE 1{v.phases[0]?.banners.length ? ` (${v.phases[0].banners.length})` : ''} · PHASE 2{v.phases[1]?.banners.length ? ` (${v.phases[1].banners.length})` : ''}</span>
		</div>
	{:else}
		<p class="zz-sub">No versions in the data yet.</p>
	{/each}
</section>

{#if cur}
	<section class="zz-card" aria-labelledby="det-h">
		<div class="zz-between" style="align-items: baseline"><h2 id="det-h" class="zz-h2s">Version {cur.version} in detail</h2>{#if cur.start}<span class="zz-monol">LIVE {day(cur.start).toUpperCase()}</span>{/if}</div>
		<ul class="det">
			{#each cur.phases as p (p.phase)}
				{#if p.banners.length}
					<li>Phase {p.phase}: {#each p.banners as b, i (b.channel + b.names.join())}{i ? ' · ' : ''}{b.names.join(', ')}{b.kind === 'weapon' ? ' (W-Engine)' : ''}{b.rerun ? ' rerun' : ''}{#if b.wanted}<span class="zz-orange"> · ★ wanted</span>{/if}{/each}</li>
				{/if}
			{/each}
			{#if cur.agents.length}<li>New agents: {cur.agents.join(', ')}</li>{/if}
			{#each cur.events.slice(0, 8) as e (e)}<li>{e}</li>{/each}
		</ul>
		<a class="zz-monob zz-lime" href="{data.base}/calendar">OPEN IN CALENDAR →</a>
	</section>
{/if}

<style>
	.line { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 18px; padding: 20px; }
	.ver { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
	.top { height: 10px; display: block; margin-bottom: 14px; }
	.vn { font: 400 40px/1 Anton, sans-serif; color: #f1f1ec; }
	.lbl { font: 600 10px 'JetBrains Mono', monospace; color: #a3a39c; margin-top: 10px; letter-spacing: 0.04em; }
	.val { font-size: 14px; color: #f1f1ec; line-height: 1.35; }
	.ph { display: flex; gap: 6px; margin-top: 12px; }
	.ph span { height: 5px; flex: 1; display: block; }
	.det { margin: 6px 0 12px; padding-left: 18px; display: flex; flex-direction: column; gap: 8px; color: #f1f1ec; font-size: 15px; }
</style>
