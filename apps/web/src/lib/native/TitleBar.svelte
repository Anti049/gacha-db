<!--
  The app window's title bar on desktop (12B.6): the window has no system frame, so the page draws it, with the
  game links and the search box; it is a drag region, and its buttons minimise, maximise and close the window.
-->
<script lang="ts">
	import { getCurrentWindow } from '@tauri-apps/api/window';
	import { GAMES, gameUrl } from '#lib/hosts.ts';
	const w = () => getCurrentWindow();
</script>

<div class="bar" data-tauri-drag-region>
	<span class="name" data-tauri-drag-region>Gacha Planner</span>
	<nav class="games" aria-label="Games">
		{#each GAMES.filter((g) => g.enabled) as g (g.id)}<a href={gameUrl(g.id, '/')}>{g.short}</a>{/each}
		<a href={gameUrl('zzz', '/search')} aria-label="Search">Search</a>
	</nav>
	<span class="grow" data-tauri-drag-region></span>
	<div class="btns">
		<button type="button" aria-label="Minimise" onclick={() => w().minimize()}>–</button>
		<button type="button" aria-label="Maximise" onclick={() => w().toggleMaximize()}>□</button>
		<button type="button" aria-label="Close" class="x" onclick={() => w().close()}>✕</button>
	</div>
</div>

<style>
	.bar { height: 34px; display: flex; align-items: center; background: #0b0b0b; border-bottom: 1px solid #222; user-select: none; position: sticky; top: 0; z-index: 60; }
	.name { padding: 0 14px; font: 700 11px 'JetBrains Mono Variable', monospace; color: #d4f34a; letter-spacing: 1px; text-transform: uppercase; }
	.games { display: flex; gap: 2px; }
	.games a { color: #c9c9c2; font: 600 12px 'Archivo Variable', sans-serif; padding: 6px 10px; text-decoration: none; }
	.games a:hover { background: #1f1f1f; color: #f1f1ec; }
	.grow { flex: 1; align-self: stretch; }
	.btns { display: flex; height: 100%; }
	button { width: 46px; height: 100%; border: 0; background: transparent; color: #c9c9c2; font-size: 13px; cursor: pointer; }
	button:hover { background: #222; }
	.x:hover { background: #c42b1c; color: #fff; }
</style>
