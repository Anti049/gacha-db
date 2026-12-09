<!-- Start page (12B.1): decides where to go, then gets out of the way. -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { memoryStore, sqlStore, STORE_KEYS } from '@gp/offline';
	import { isTauri } from '@tauri-apps/api/core';
	import { getSetting } from '#lib/settings.ts';
	import { decide, tauriHandshake } from '#lib/start.ts';
	let status = $state('Looking for your server…');
	$effect(() => {
		void (async () => {
			const store = isTauri() ? await sqlStore() : memoryStore();
			const server = isTauri() ? await getSetting<string>(STORE_KEYS.server) : null;
			const d = await decide(server, (s) => tauriHandshake(s), () => store.games());
			if (d.kind === 'live') {
				status = 'Opening your server…';
				window.location.replace(d.server);
			} else if (d.kind === 'offline') await goto(`/offline/${d.game}`, { replaceState: true });
			else await goto(d.kind === 'connect' ? '/connect' : '/no-copy', { replaceState: true });
		})();
	});
</script>

<main class="center"><span class="zz-monob zz-lime">GACHA PLANNER</span><p class="zz-sub">{status}</p></main>

<style>
	.center { min-height: 80vh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; }
</style>
