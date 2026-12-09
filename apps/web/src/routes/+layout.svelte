<script lang="ts">
	// Global styles (Tailwind + theme tokens) load once here for every page.
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<!-- Installable (Phase 9D.6): the manifest, the iOS home-screen icon and the browser chrome colour. -->
	<link rel="manifest" href="/manifest.webmanifest" />
	<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
	<meta name="theme-color" content="#141414" />
</svelte:head>

<a class="skip" href="#main">Skip to content</a>
{@render children()}

<style>
	.skip { position: absolute; left: -999px; top: 8px; z-index: 50; background: var(--accent); color: var(--accent-ink); padding: 6px 10px; border-radius: 6px; }
	.skip:focus { left: 8px; }
</style>
