<!--
  The offline app's frame (12B.7): the banner saying how old the copy is, a short rail with the screens that
  work offline, and the page. While offline it checks every minute whether the server is back and whether it
  has newer data, then offers Update (download the new copy and stay) or Go live.
-->
<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { type GameId, SNAPSHOT_SCHEMA, type Snapshot } from '@gp/core';
	import { refreshCopy, STORE_KEYS, sqlStore, tauriFetch } from '@gp/offline';
	import { isTauri } from '@tauri-apps/api/core';
	import { getSetting } from '#lib/settings.ts';
	import { tauriHandshake } from '#lib/start.ts';
	let { data, children } = $props();

	type State = { kind: 'offline' } | { kind: 'newer'; from: string } | { kind: 'same' } | { kind: 'too-old' };
	let bar = $state<State>({ kind: 'offline' });
	let busy = $state(false);
	let server = $state<string | null>(null);
	const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
	const LINKS = [
		['', 'Dashboard'],
		['/roster', 'Agents'],
		['/team', 'Team Builder'],
		['/pulls', 'Pulls'],
		['/database/discs', 'Database'],
		['/search', 'Search'],
	] as const;
	const here = $derived(page.url.pathname.replace(data.base, '') || '');

	/** Is the server back, and does it have a newer copy? A 304 costs almost nothing when nothing changed. */
	async function check() {
		if (!isTauri()) return;
		server = await getSetting<string>(STORE_KEYS.server);
		const token = await getSetting<string>(STORE_KEYS.token);
		if (!server) return;
		try {
			await tauriHandshake(server);
		} catch {
			bar = { kind: 'offline' };
			return;
		}
		if (!token) {
			bar = { kind: 'same' };
			return;
		}
		const fetch = await tauriFetch();
		const res = await fetch(`${server}/api/app/snapshot?game=${data.snapshot.game}`, {
			headers: { authorization: `Bearer ${token}`, 'if-none-match': `"${data.snapshot.etag}"` },
		});
		if (res.status === 304 || !res.ok) bar = { kind: 'same' };
		else {
			const snap = (await res.json()) as Snapshot;
			bar = snap.schema !== SNAPSHOT_SCHEMA ? { kind: 'too-old' } : { kind: 'newer', from: snap.syncedAt };
		}
	}
	$effect(() => {
		void check();
		const t = setInterval(check, 60_000);
		return () => clearInterval(t);
	});
	async function update() {
		if (!server) return;
		busy = true;
		try {
			const token = (await getSetting<string>(STORE_KEYS.token)) ?? '';
			await refreshCopy(server, token, data.snapshot.game as GameId, await sqlStore(), await tauriFetch());
			await invalidateAll();
			bar = { kind: 'same' };
		} finally {
			busy = false;
		}
	}
</script>

<div class="banner" role="status">
	{#if bar.kind === 'offline'}
		<span>OFFLINE · data from {when(data.snapshot.syncedAt)}</span>
	{:else if bar.kind === 'newer'}
		<span>Your server is back. Newer data from {when(bar.from)} is available.</span>
		<button type="button" onclick={update} disabled={busy}>{busy ? 'Updating…' : 'Update'}</button>
		<button type="button" onclick={() => server && window.location.replace(server)}>Go live</button>
	{:else if bar.kind === 'same'}
		<span>Your server is back.</span>
		<button type="button" onclick={() => server && window.location.replace(server)}>Go live</button>
	{:else}
		<span>Your server's data needs a newer app version.</span>
		<a href="https://github.com/Anti049/gacha-db/releases/latest" target="_blank" rel="noreferrer">Get the update</a>
	{/if}
</div>

<div class="zz">
	<nav class="rail" aria-label="Offline screens">
		<span class="emblem" aria-hidden="true">Z</span>
		{#each LINKS as [p, label] (p)}
			<a href="{data.base}{p}" class:on={p === '' ? here === '' : here.startsWith(p.split('/').slice(0, 2).join('/'))} aria-current={here === p ? 'page' : undefined}>{label}</a>
		{/each}
	</nav>
	<main id="main" class="zz-main">{@render children()}</main>
</div>

<style>
	.banner { display: flex; gap: 12px; align-items: center; padding: 8px 14px; background: #ff8a3d; color: #0a0a0a; font: 700 12px 'JetBrains Mono Variable', monospace; position: sticky; top: 0; z-index: 40; }
	.banner button, .banner a { background: #0a0a0a; color: #f1f1ec; border: 0; padding: 4px 10px; font: inherit; cursor: pointer; text-decoration: none; }
	.rail { width: 120px; flex: none; display: flex; flex-direction: column; gap: 4px; padding: 16px 8px; min-height: 100vh; background: #0b0b0b; position: relative; z-index: 2; }
	.emblem { width: 44px; height: 44px; margin: 0 auto 12px; background: #d4f34a; color: #0a0a0a; display: flex; align-items: center; justify-content: center; font: 400 26px Anton, sans-serif; }
	.rail a { color: #c9c9c2 !important; padding: 8px 10px; font: 600 13px 'Archivo Variable', sans-serif; text-decoration: none; }
	.rail a.on { background: #d4f34a; color: #0a0a0a !important; }
</style>
