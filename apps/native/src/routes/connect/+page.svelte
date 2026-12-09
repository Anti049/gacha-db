<!--
  First run on desktop (12B.8): pick one of the servers this build was made for, check it answers and is
  compatible, choose the three switches, then continue to the server's sign-in page. Phones can also pair by QR.
-->
<script lang="ts">
	import { isTauri } from '@tauri-apps/api/core';
	import { STORE_KEYS } from '@gp/offline';
	import servers from '#lib/servers.json';
	import { setSetting } from '#lib/settings.ts';
	import { compareVersions, type Handshake, tauriHandshake } from '#lib/start.ts';
	import { version as appVersion } from '../../../package.json';

	let server = $state(servers[0] ?? '');
	let check = $state<{ ok: boolean; text: string } | null>(null);
	let startup = $state(true);
	let shortcut = $state(true);
	let notify = $state(true);
	let mobile = $state(false);
	$effect(() => {
		if (!isTauri()) return;
		void import('@tauri-apps/plugin-os').then(({ platform }) => (mobile = ['android', 'ios'].includes(platform())));
	});
	$effect(() => {
		void test(server);
	});
	async function test(s: string) {
		check = null;
		if (!s) return;
		try {
			const h: Handshake = await tauriHandshake(s);
			if (h.app !== 'gacha-planner') check = { ok: false, text: 'That address is not a Gacha Planner server.' };
			else if (compareVersions(appVersion, h.minAppVersion) < 0)
				check = { ok: false, text: `The server needs app ${h.minAppVersion} or newer; this is ${appVersion}.` };
			else check = { ok: true, text: `Reachable · server ${h.serverVersion} · app ${appVersion} is compatible` };
		} catch {
			check = { ok: false, text: 'Not reachable right now. Check the address or your connection.' };
		}
	}
	async function go() {
		await setSetting(STORE_KEYS.server, server);
		await setSetting(STORE_KEYS.shortcut, shortcut);
		await setSetting(STORE_KEYS.notifications, notify);
		if (!mobile) {
			const { enable, disable } = await import('@tauri-apps/plugin-autostart');
			await (startup ? enable() : disable());
		}
		if (notify) {
			const { isPermissionGranted, requestPermission } = await import('@tauri-apps/plugin-notification');
			if (!(await isPermissionGranted())) await requestPermission();
		}
		window.location.replace(`${server}/login`);
	}
</script>

<main class="wrap">
	<span class="zz-monob zz-lime">GACHA PLANNER</span>
	<h1 class="zz-h1">Connect to your server</h1>
	<p class="zz-lead">This app opens your Gacha Planner server and keeps a read-only copy of your data for when it cannot be reached.</p>
	<label class="zz-monos" for="srv">SERVER</label>
	<select id="srv" class="zz-input" bind:value={server}>{#each servers as s (s)}<option value={s}>{s}</option>{/each}</select>
	{#if check}<p class={check.ok ? 'zz-good' : 'zz-bad'} role="status">{check.text}</p>{:else}<p class="zz-sub">Checking…</p>{/if}
	{#if !mobile}
		<label class="sw"><input type="checkbox" bind:checked={startup} /> Start with your computer</label>
		<label class="sw"><input type="checkbox" bind:checked={shortcut} /> Quick search with Ctrl/Cmd + Shift + G</label>
	{/if}
	<label class="sw"><input type="checkbox" bind:checked={notify} /> System notifications for your alerts</label>
	<div class="zz-row" style="gap: 8px; margin-top: 12px">
		<button class="zz-btn on" type="button" disabled={!check?.ok} onclick={go}>Continue</button>
		{#if mobile}<a class="zz-btn" href="/pair">Pair with a QR code</a>{/if}
	</div>
</main>

<style>
	.wrap { max-width: 560px; margin: 0 auto; padding: 48px 24px; display: flex; flex-direction: column; gap: 10px; }
	.sw { display: flex; gap: 10px; align-items: center; font-size: 15px; }
</style>
