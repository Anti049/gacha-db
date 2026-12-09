<!-- Offline changes (12C.4): rejected changes with Retry and Discard; the last Update's conflicts. -->
<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import type { OutboxRow } from '@gp/offline';
	import { discardChange, retryChange } from '@gp/offline';
	import { getStore } from '#lib/edits.ts';
	import { lastSend } from '#lib/sent.svelte.ts';
	let { data } = $props();

	const KIND: Record<string, string> = { wishlist: 'Wishlist', goal: 'Goal', saved_team: 'Team', setting: 'Setting' };
	/** A readable name for what the change was about. */
	function what(r: OutboxRow) {
		const b = r.body as { members?: string[]; target?: { id: string } } | null;
		if (r.kind === 'wishlist') return data.names[r.entityId] ?? r.entityId;
		if (r.kind === 'goal' && b?.target) return data.names[b.target.id] ?? b.target.id;
		if (r.kind === 'saved_team' && b?.members) return b.members.map((m) => data.names[m] ?? m).join(' · ');
		return r.op === 'delete' ? 'deleted' : r.entityId;
	}
	const message = (r: OutboxRow) => (r.result && 'message' in r.result ? r.result.message : '');
	async function act(fn: typeof retryChange, id: string) {
		await fn(await getStore(), id);
		await invalidateAll();
	}
</script>

<section class="wrap">
	<p class="zz-monos zz-dim">THIS DEVICE</p>
	<h1 class="zz-h">OFFLINE CHANGES</h1>

	<h2 class="zz-monob">COULDN'T BE APPLIED</h2>
	{#if data.rejected.length}
		<ul class="list">
			{#each data.rejected as r (r.id)}
				<li class="zz-card">
					<div class="zz-row top"><span class="zz-tag">{KIND[r.kind]}</span><span class="name">{what(r)}</span></div>
					<p class="zz-sub">{message(r)}</p>
					<div class="zz-row acts">
						<button class="zz-btn sm" type="button" onclick={() => act(retryChange, r.id)}>Retry</button>
						<button class="zz-btn sm" type="button" onclick={() => act(discardChange, r.id)}>Discard</button>
					</div>
				</li>
			{/each}
		</ul>
		<p class="zz-sub">Retry sends it again on the next Update.</p>
	{:else}
		<p class="zz-sub">Nothing waiting.</p>
	{/if}

	{#if lastSend.result?.conflicts.length}
		<h2 class="zz-monob">CONFLICTS IN THE LAST UPDATE</h2>
		<ul class="list">
			{#each lastSend.result.conflicts as r (r.id)}
				<li class="zz-card">
					<div class="zz-row top">
						<span class="zz-tag">{KIND[r.kind]}</span><span class="name">{what(r)}</span>
						<span class="zz-tag {r.result && 'kept' in r.result && r.result.kept === 'yours' ? 'zz-lime' : 'zz-orange'}">
							{r.result && 'kept' in r.result && r.result.kept === 'yours' ? 'yours kept' : "web's kept"}
						</span>
					</div>
					<p class="zz-sub">{message(r)}</p>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.wrap { padding: 24px; display: flex; flex-direction: column; gap: 14px; max-width: 760px; }
	.list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
	.list li { padding: 12px 16px; display: flex; flex-direction: column; gap: 6px; }
	.top { gap: 10px; align-items: center; }
	.acts { gap: 8px; }
	.name { font: 700 15px 'Archivo Variable', sans-serif; }
</style>
