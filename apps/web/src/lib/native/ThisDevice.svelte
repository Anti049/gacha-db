<!--
  Settings → This device (12B.6), shown only inside the app: start with the computer, notifications, the
  quick-search shortcut, and removing this device (its token is deleted; the next start asks to sign in).
-->
<script lang="ts">
	import { isTauri } from '@tauri-apps/api/core';
	import { STORE_KEYS } from '@gp/offline';
	let inApp = $state(false);
	let desktop = $state(false);
	let startup = $state(false);
	let shortcut = $state(true);
	let notify = $state(false);
	const settings = async () => (await import('@tauri-apps/plugin-store')).load('settings.json', { autoSave: true, defaults: {} });
	$effect(() => {
		if (!isTauri()) return;
		inApp = true;
		void (async () => {
			const { platform } = await import('@tauri-apps/plugin-os');
			desktop = !['android', 'ios'].includes(platform());
			if (desktop) startup = await (await import('@tauri-apps/plugin-autostart')).isEnabled();
			notify = await (await import('@tauri-apps/plugin-notification')).isPermissionGranted();
			shortcut = (await (await settings()).get<boolean>(STORE_KEYS.shortcut)) !== false;
		})();
	});
	async function setStartup(on: boolean) {
		const a = await import('@tauri-apps/plugin-autostart');
		await (on ? a.enable() : a.disable());
		startup = on;
	}
	async function setShortcut(on: boolean) {
		await (await settings()).set(STORE_KEYS.shortcut, on);
		const g = await import('@tauri-apps/plugin-global-shortcut');
		if (!on) await g.unregisterAll();
		shortcut = on;
	}
	async function askNotify() {
		const n = await import('@tauri-apps/plugin-notification');
		notify = (await n.requestPermission()) === 'granted';
	}
	async function forget() {
		const s = await settings();
		await s.delete(STORE_KEYS.token);
		window.location.assign('/settings');
	}
</script>

{#if inApp}
	<section aria-labelledby="td" class="sys-card">
		<h2 id="td" class="sys-h2">This device</h2>
		{#if desktop}
			<label class="sys-check"><input type="checkbox" checked={startup} onchange={(e) => setStartup(e.currentTarget.checked)} /><span><div class="t">Start with your computer</div></span></label>
			<label class="sys-check"><input type="checkbox" checked={shortcut} onchange={(e) => setShortcut(e.currentTarget.checked)} /><span><div class="t">Quick search shortcut</div><div class="h">Ctrl/Cmd + Shift + G from anywhere</div></span></label>
		{/if}
		<label class="sys-check"><input type="checkbox" checked={notify} disabled={notify} onchange={askNotify} /><span><div class="t">System notifications</div><div class="h">{notify ? 'Allowed. Turn them off in your system settings.' : 'Ask the system for permission'}</div></span></label>
		<button type="button" class="sys-btn wide" onclick={forget}>Remove this device</button>
	</section>
{/if}
