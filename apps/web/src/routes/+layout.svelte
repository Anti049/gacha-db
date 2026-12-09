<script lang="ts">
	// Global styles (Tailwind + theme tokens) load once here for every page.
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';

	import { startNative } from '#lib/native/index.ts';
	import { native } from '#lib/native/state.svelte.ts';
	import TitleBar from '#lib/native/TitleBar.svelte';

	let { children }: LayoutProps = $props();
	// Phase 12B: inside the desktop or mobile app, start the native extras once; in a browser this does nothing.
	$effect(() => {
		void startNative();
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<!-- Installable (Phase 9D.6): the manifest, the iOS home-screen icon and the browser chrome colour. -->
	<link rel="manifest" href="/manifest.webmanifest" />
	<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
	<meta name="theme-color" content="#141414" />
</svelte:head>

<a class="skip" href="#main">Skip to content</a>
{#if native.desktop}<TitleBar />{/if}
{#if native.update}
	<div class="update" role="status">
		Update ready: version {native.update.version}.
		<button type="button" onclick={() => native.update?.install()}>Restart now</button>
	</div>
{/if}
{@render children()}

<style>
	.skip { position: absolute; left: -999px; top: 8px; z-index: 50; background: var(--accent); color: var(--accent-ink); padding: 6px 10px; border-radius: 6px; }
	.skip:focus { left: 8px; }
	.update { position: fixed; right: 16px; bottom: 16px; z-index: 70; background: #d4f34a; color: #0a0a0a; padding: 10px 14px; font: 600 13px system-ui, sans-serif; display: flex; gap: 10px; align-items: center; }
	.update button { background: #0a0a0a; color: #f1f1ec; border: 0; padding: 6px 10px; cursor: pointer; }
</style>
