<!--
  Shell of the bundled pages: the styles, the title bar on desktop (the window has no system frame), and the
  biometric lock on phones (12B.9) when the app comes back after more than five minutes in the background.
-->
<script lang="ts">
	import '../app.css';
	import { isTauri } from '@tauri-apps/api/core';
	import { STORE_KEYS } from '@gp/offline';
	import TitleBar from '#lib/TitleBar.svelte';
	import { getSetting } from '#lib/settings.ts';
	let { children } = $props();
	let desktop = $state(false);
	let locked = $state(false);
	$effect(() => {
		if (!isTauri()) return;
		void (async () => {
			const { platform } = await import('@tauri-apps/plugin-os');
			const p = platform();
			desktop = !['android', 'ios'].includes(p);
			if (desktop || !(await getSetting<boolean>(STORE_KEYS.biometric))) return;
			let hiddenAt = 0;
			document.addEventListener('visibilitychange', async () => {
				if (document.hidden) hiddenAt = Date.now();
				else if (hiddenAt && Date.now() - hiddenAt > 5 * 60_000) await unlock();
			});
		})();
	});
	async function unlock() {
		locked = true;
		const { authenticate } = await import('@tauri-apps/plugin-biometric');
		try {
			await authenticate('Unlock Gacha Planner', { allowDeviceCredential: true });
			locked = false;
		} catch {
			// Stays covered; the button below tries again.
		}
	}
</script>

{#if desktop}<TitleBar />{/if}
{#if locked}
	<div class="lock"><button class="zz-btn on" type="button" onclick={unlock}>Unlock</button></div>
{:else}
	{@render children()}
{/if}

<style>
	.lock { position: fixed; inset: 0; background: #141414; display: flex; align-items: center; justify-content: center; z-index: 100; }
</style>
