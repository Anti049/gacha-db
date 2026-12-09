<!--
  Game shell from the ZZZ mockups: the watermark, the icon rail, the search bar ("/" focuses it) and the
  page. Games without an adapter show "coming soon" in the same frame.
-->
<script lang="ts">
	import '#lib/ui/zzz.css';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { rootUrl } from '#lib/hosts.ts';
	import GameRail from '#lib/ui/GameRail.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
	// Keep the theme right during client-side navigation between games (the server sets it on first load).
	$effect(() => {
		document.documentElement.dataset.game = data.game;
	});
	const title = $derived(`${(page.data as { title?: string }).title ?? 'Dashboard'} · ${data.info?.short ?? data.game}`);
	const name = $derived((data.info?.name ?? data.game).toUpperCase());
	/** The watermark: the game's name repeated, as in the mockups. */
	const water = $derived(Array.from({ length: 7 }, (_, i) => Array.from({ length: 4 }, () => name).join(' ').split(' ').slice(i % 3, i % 3 + 4).join(' ')).join('\n'));
	let search = $state<HTMLInputElement>();
	let q = $state('');
	function onKey(e: KeyboardEvent) {
		const t = e.target as HTMLElement;
		if (t.closest('input, textarea, select, [contenteditable]')) return;
		if (e.key === '/' || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) {
			e.preventDefault();
			search?.focus();
		}
	}
	const submit = (e: SubmitEvent) => {
		e.preventDefault();
		if (q.trim()) goto(`${data.base}/search?q=${encodeURIComponent(q.trim())}`);
	};
</script>

<svelte:head><title>{title}</title></svelte:head>
<svelte:window onkeydown={onKey} />

<div class="zz">
	<div aria-hidden="true" class="zz-water"><div>{water}</div></div>
	<GameRail game={data.game} base={data.base} pendingRules={data.pendingRules} extra={data.extraPages} />
	<main id="main" class="zz-main">
		{#if data.enabled}
			<form role="search" class="zz-search" onsubmit={submit}>
				<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-4-4"></path></svg>
				<input bind:this={search} bind:value={q} placeholder="Search {data.info?.short ?? data.game} or ask a question…" aria-label="Search or ask a question" />
				<span class="zz-key" aria-hidden="true">/</span>
			</form>
			{@render children()}
		{:else}
			<div class="zz-meta">{name} · coming soon</div>
			<h1 class="zz-h1">{data.info?.name ?? data.game}</h1>
			<p class="zz-lead">This game's data sources and planner arrive in a later phase.</p>
			<div><a class="zz-btn" href={rootUrl('/')}>Back to all games</a></div>
		{/if}
	</main>
</div>
