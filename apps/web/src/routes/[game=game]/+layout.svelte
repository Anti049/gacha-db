<!-- Game shell: the rail, the game's theme and the page. Games without an adapter show "coming soon". -->
<script lang="ts">
	import { page } from '$app/state';
	import { rootUrl } from '#lib/hosts.ts';
	import Rail from '#lib/ui/Rail.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
	// Keep the theme right during client-side navigation between games (the server sets it on first load).
	$effect(() => {
		document.documentElement.dataset.game = data.game;
	});
	const title = $derived(`${(page.data as { title?: string }).title ?? 'Dashboard'} · ${data.info?.short ?? data.game}`);
</script>

<svelte:head><title>{title}</title></svelte:head>

<div class="shell">
	<Rail game={data.game} base={data.base} profiles={data.profiles} profileId={data.profileId} pendingRules={data.pendingRules} />
	<main id="main">
		{#if data.enabled}
			{@render children()}
		{:else}
			<section class="soon card">
				<h1 class="display">{data.info?.name ?? data.game}</h1>
				<p>Coming soon: this game's data sources and planner arrive in a later phase.</p>
				<a class="link" href={rootUrl('/')}>Back to all games</a>
			</section>
		{/if}
	</main>
</div>

<style>
	.shell { display: flex; min-height: 100vh; }
	main { flex: 1; min-width: 0; padding: 24px 28px 80px; max-width: 1400px; }
	.soon { padding: 40px; text-align: center; margin-top: 10vh; }
	.soon h1 { font-size: 3rem; margin: 0 0 8px; }
	@media (max-width: 720px) { main { padding: 16px 12px 96px; } }
</style>
