<!--
  Pair a phone (12B.9): scan the QR code from Settings → Devices on your server. The code's address must be one
  of the servers this build was made for; then the app opens it, and the server signs this phone in.
-->
<script lang="ts">
	import { STORE_KEYS } from '@gp/offline';
	import servers from '#lib/servers.json';
	import { pairTarget } from '#lib/pair.ts';
	import { setSetting } from '#lib/settings.ts';
	let error = $state('');
	let biometric = $state(true);
	async function scan() {
		error = '';
		const { scan, Format } = await import('@tauri-apps/plugin-barcode-scanner');
		const r = await scan({ formats: [Format.QRCode] });
		const target = pairTarget(r.content, servers);
		if (!target) {
			error = 'That QR code is not a pairing code for your server.';
			return;
		}
		await setSetting(STORE_KEYS.server, servers.find((s) => target.host.endsWith(new URL(s).host)) ?? target.origin);
		await setSetting(STORE_KEYS.biometric, biometric);
		window.location.replace(target.href);
	}
</script>

<main class="wrap">
	<h1 class="zz-h1">Pair this phone</h1>
	<p class="zz-lead">On your computer, open Settings → Devices → Pair a phone, then scan the code.</p>
	<label class="sw"><input type="checkbox" bind:checked={biometric} /> Lock with fingerprint or face after 5 minutes away</label>
	<button class="zz-btn on" type="button" onclick={scan}>Scan the QR code</button>
	{#if error}<p class="zz-bad" role="alert">{error}</p>{/if}
	<a class="zz-btn" href="/connect">Sign in with your password instead</a>
</main>

<style>
	.wrap { max-width: 560px; margin: 0 auto; padding: 48px 24px; display: flex; flex-direction: column; gap: 14px; }
	.sw { display: flex; gap: 10px; align-items: center; font-size: 15px; }
</style>
