<!--
  News, as the mockup (ZZZ-News.dc.html): filters, then one row per item — image, source tag, date, the
  ★ WANTED AGENT flag, title (linking out) and summary. Your YouTube channels are managed below the feed.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { MetaLine } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	const FILTERS = [['all', 'All'], ['official', 'Official'], ['guide', 'zzz-build'], ['video', 'Videos'], ['codes', 'Codes']] as const;
	let f = $state<string>('all');
	const shown = $derived(data.items.filter((n) => f === 'all' || n.kind === f));
	const day = (iso: string) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '');
</script>

<header>
	<MetaLine meta={data.meta} />
	<h1 class="zz-h1" style="margin-top: 4px">News</h1>
	<p class="zz-lead">Official notices, zzz-build articles, videos from your channels and new codes in one feed. Items about agents you want are marked.</p>
</header>

<div role="group" aria-label="Filter" class="zz-row" style="gap: 6px; flex-wrap: wrap">
	{#each FILTERS as [k, l] (k)}<button class="zz-btn" class:on={f === k} type="button" aria-pressed={f === k} onclick={() => (f = k)}>{l}</button>{/each}
</div>

<section class="zz-card" style="padding: 0" aria-label="Feed">
	{#each shown as n (n.kind + n.title + n.date)}
		<article class="item">
			<div class="img">{#if n.image}<img src={n.image} alt="" loading="lazy" referrerpolicy="no-referrer" />{:else}<span class="zz-monos">{n.kind === 'codes' ? 'CODE' : 'NEWS'}</span>{/if}</div>
			<div class="body">
				<div class="zz-row" style="gap: 10px; flex-wrap: wrap">
					<span class="src">{n.src}</span>
					<span class="zz-monol">{day(n.date)}</span>
					{#if n.wanted}<span class="zz-tag" style="background: #ff8a3d; color: #0a0a0a">★ WANTED AGENT</span>{/if}
				</div>
				{#if n.url}<a class="ttl" href={n.url} target="_blank" rel="noreferrer">{n.title}</a>{:else}<span class="ttl">{n.title}</span>{/if}
				<span class="zz-sub sum">{n.summary}</span>
			</div>
		</article>
	{:else}
		<p class="zz-sub" style="padding: 18px">Nothing here yet: the feed fills as notices, articles and videos sync.</p>
	{/each}
</section>

<section class="zz-card" aria-labelledby="ch-h">
	<div class="zz-titlerow" style="gap: 12px"><h2 id="ch-h" class="zz-h2s">Your channels</h2><span class="zz-monol">YOUTUBE · THE OFFICIAL CHANNEL IS ALWAYS INCLUDED</span></div>
	{#each data.channels as c (c.id)}
		<form method="POST" action="?/removeChannel" use:enhance class="zz-line" style="gap: 10px; align-items: center">
			<input type="hidden" name="id" value={c.id} />
			<a class="grow" href="https://www.youtube.com/channel/{c.id}" target="_blank" rel="noreferrer" style="color: #f1f1ec">{c.name}</a>
			<span class="zz-monos">{c.id}</span>
			<button class="zz-btn sm" aria-label="Stop following {c.name}">✕</button>
		</form>
	{/each}
	<form method="POST" action="?/addChannel" use:enhance class="zz-row" style="gap: 8px; flex-wrap: wrap">
		<input class="zz-input" name="channel" placeholder="youtube.com/channel/UC… or UC…" aria-label="Channel URL or id" style="flex: 2; min-width: 260px" />
		<input class="zz-input" name="name" placeholder="Name (optional)" aria-label="Channel name" style="flex: 1; min-width: 160px" />
		<button class="zz-btn on">Follow</button>
	</form>
	{#if form?.error}<p class="zz-orange" role="alert" style="margin: 0">{form.error}</p>{/if}
	<p class="zz-sub" style="margin: 0; font-size: 13px">New uploads appear within 3 hours. Titles, dates and links only; videos play on YouTube.</p>
</section>

<style>
	.item { display: flex; gap: 16px; padding: 16px 18px; border-top: 1px solid #2c2c2c; }
	.item:first-child { border-top: 0; }
	.img { width: 160px; height: 90px; flex: none; background: repeating-linear-gradient(135deg, #1b1b1b 0 10px, #222 10px 20px); display: flex; align-items: center; justify-content: center; overflow: hidden; }
	.img img { width: 100%; height: 100%; object-fit: cover; }
	.body { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
	.src { font: 700 11px 'JetBrains Mono', monospace; background: #2a2a2a; color: #f1f1ec; padding: 2px 6px; }
	.ttl { font: 700 18px Archivo, sans-serif; color: #f1f1ec !important; text-decoration: none; }
	a.ttl:hover { color: #d4f34a !important; }
	.sum { font-size: 14px; }
	.grow { flex: 1; min-width: 0; }
	.zz-btn.sm { min-height: 30px; padding: 0 10px; font-size: 11px; }
</style>
