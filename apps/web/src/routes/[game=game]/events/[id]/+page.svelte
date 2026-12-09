<!--
  Event guide, as the mockup (ZZZ-Event-guide.dc.html): the event name as the title, chips for the end date,
  the currency and where it came from; "How to do it" from the notice and wiki, "Stage notes" (approved guide or
  AI draft, labelled), "Rewards worth it" ranked against your goals, and the HoYoLAB web events running now.
-->
<script lang="ts">
	import { MetaLine } from '@gp/ui';
	import SafeMarkdown from '#lib/ui/ai/SafeMarkdown.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const e = $derived(data.e);
	const ends = $derived(new Date(e.endAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase());
</script>

<header>
	<MetaLine meta={data.meta} />
	<h1 class="zz-h1" style="margin-top: 4px">“{e.name}”</h1>
	<p class="zz-lead" style="max-width: 820px">Event guide: how to unlock and finish it, which rewards are worth your time, and your progress.</p>
	<div class="zz-row" style="gap: 8px; flex-wrap: wrap; margin-top: 10px">
		<span class="zz-tag solid">{e.ended ? `ENDED ${ends}` : `ENDS ${ends} · ${e.daysLeft} ${e.daysLeft === 1 ? 'DAY' : 'DAYS'} LEFT`}</span>
		{#if e.amount}<span class="zz-tag" style="background: #8ec5ff; color: #0a0a0a">{e.amount} POLYCHROMES{e.amountFrom === 'ocr' ? ' (OCR)' : ''}</span>{/if}
		{#if e.web}<span class="zz-tag" style="background: #ff8a3d; color: #0a0a0a">HOYOLAB WEB EVENT</span>{/if}
	</div>
</header>

<div class="zz-cols" style="gap: 16px; align-items: flex-start">
	<div class="col" style="flex: 1.6 1 520px">
		<section class="zz-card" aria-labelledby="how-h">
			<div class="zz-titlerow split"><h2 id="how-h" class="zz-h2s">How to do it</h2><span class="zz-monol">OFFICIAL NOTICE{e.wikiUrl ? ' + WIKI' : ''}</span></div>
			<ul class="list">{#each e.how as line (line)}<li>{line}</li>{:else}<li>The notice gives no unlock steps; open it for details.</li>{/each}</ul>
			<span class="zz-monos">
				{#if e.wikiUrl}From the ZZZ wiki · <a href={e.wikiUrl} target="_blank" rel="noreferrer">event page</a> · CC BY-SA{/if}
				{#if e.noticeUrl}{e.wikiUrl ? ' · ' : ''}<a href={e.noticeUrl} target="_blank" rel="noreferrer">official notice</a>{/if}
			</span>
		</section>
		<section class="zz-card" aria-labelledby="notes-h">
			<div class="zz-titlerow split"><h2 id="notes-h" class="zz-h2s">Stage notes</h2><span class="zz-monol">{e.notes ? (e.notes.status === 'approved' ? 'APPROVED GUIDE' : 'AI DRAFT · NEEDS REVIEW') : 'NONE YET'}</span></div>
			{#if e.notes}
				<div class="md"><SafeMarkdown text={e.notes.body} /></div>
				{#if data.isAdmin && e.notes.status !== 'approved'}<a class="zz-monob zz-lime" href="{data.base}/guides/{e.notes.id}">REVIEW THE DRAFT →</a>{/if}
			{:else}
				<p class="zz-sub" style="margin: 12px 0 0">No stage notes yet: the AI drafts them once the wiki has an event page{e.wikiUrl ? ' (it does; the next guides run picks it up)' : ''}.</p>
			{/if}
		</section>
	</div>
	<div class="col" style="flex: 1 1 380px">
		<section class="zz-card" aria-labelledby="rw-h">
			<div class="zz-titlerow split"><h2 id="rw-h" class="zz-h2s">Rewards worth it</h2><span class="zz-monol">RANKED BY VALUE</span></div>
			<ul class="list">{#each e.rewards as r (r.text)}<li><b>{r.text}</b> — {r.why}</li>{:else}<li>The notice lists no rewards we could read.</li>{/each}</ul>
		</section>
		<section class="zz-card" aria-labelledby="web-h">
			<div class="zz-titlerow split"><h2 id="web-h" class="zz-h2s">Web events</h2><span class="zz-monol">HOYOLAB</span></div>
			{#each data.web as w (w.id)}
				<p class="wl">“{w.name}”{w.amount ? `: ${w.amount} Polychromes` : ''}. On Today until done.</p>
			{:else}
				<p class="wl">No HoYoLAB web events running now.</p>
			{/each}
			{#if data.web.length}<a class="zz-monob zz-lime" href="{data.base}/today">OPEN TODAY →</a>{/if}
		</section>
	</div>
</div>

<style>
	.col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
	.list { margin: 14px 0; padding-left: 18px; display: flex; flex-direction: column; gap: 10px; font-size: 15px; color: #f1f1ec; line-height: 1.45; }
	.zz-monos a { color: inherit; text-decoration: underline; }
	.md { margin-top: 12px; font-size: 15px; color: #f1f1ec; }
	.wl { margin: 12px 0 10px; font-size: 15px; color: #f1f1ec; }
</style>
