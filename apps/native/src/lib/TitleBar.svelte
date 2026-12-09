<!--
  The window's title bar on desktop (the window has no system frame, 12B.4): a drag region with the app name
  and minimise / maximise / close. The live web app draws its own; this one is for the bundled pages.
-->
<script lang="ts">
	import { getCurrentWindow } from '@tauri-apps/api/window';
	let { label = 'Gacha Planner' }: { label?: string } = $props();
	const w = () => getCurrentWindow();
</script>

<div class="bar" data-tauri-drag-region>
	<span class="name" data-tauri-drag-region>{label}</span>
	<div class="btns">
		<button type="button" aria-label="Minimise" onclick={() => w().minimize()}>–</button>
		<button type="button" aria-label="Maximise" onclick={() => w().toggleMaximize()}>□</button>
		<button type="button" aria-label="Close" class="x" onclick={() => w().close()}>✕</button>
	</div>
</div>

<style>
	.bar { height: 34px; display: flex; align-items: center; justify-content: space-between; background: #0b0b0b; border-bottom: 1px solid #222; user-select: none; position: sticky; top: 0; z-index: 50; }
	.name { padding-left: 12px; font: 700 11px 'JetBrains Mono Variable', monospace; color: #d4f34a; letter-spacing: 1px; text-transform: uppercase; }
	.btns { display: flex; height: 100%; }
	button { width: 46px; height: 100%; border: 0; background: transparent; color: #c9c9c2; font-size: 13px; cursor: pointer; }
	button:hover { background: #222; }
	.x:hover { background: #c42b1c; color: #fff; }
</style>
