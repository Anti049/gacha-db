<!-- Today: Battery and activity from HoYoLAB, check-in, codes, events ending soon, and the daily checklist. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { rootUrl } from '#lib/hosts.ts';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const hours = (s: number) => `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
	const left = (iso: string) => `${Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 3600_000))}h left`;
	let copied = $state('');
	const copy = async (code: string) => {
		await navigator.clipboard.writeText(code);
		copied = code;
	};
</script>

<h1 class="display">Today <span class="mono small muted">{data.day} server time</span></h1>
<div class="grid">
	<section class="card pad">
		<h2 class="display h2">Notes</h2>
		{#if data.notes?.battery}
			<p class="label">Battery Charge <span class="mono">{data.notes.battery.current}/{data.notes.battery.max} · full in {hours(data.notes.battery.secondsToFull)}</span></p>
			<div class="bar"><span style="width:{(data.notes.battery.current / data.notes.battery.max) * 100}%"></span></div>
			{#if data.notes.engagement}<p class="label">Daily activity <span class="mono">{data.notes.engagement.current}/{data.notes.engagement.max}</span></p><div class="bar"><span style="width:{(data.notes.engagement.current / data.notes.engagement.max) * 100}%"></span></div>{/if}
			{#if data.notes.ridusWeekly}<p class="label">Ridu Weekly <span class="mono">{data.notes.ridusWeekly.current}/{data.notes.ridusWeekly.max}</span></p>{/if}
			<p class="small muted">Scratch card {data.notes.scratchCardDone ? 'done' : 'not done'} · video store {data.notes.videoStore?.toLowerCase().replace(/_/g, ' ')}</p>
		{:else}<p class="muted">{data.linked ? 'Notes arrive with the next sync (every 30 minutes).' : 'Link HoYoLAB on the Accounts page for live notes.'} <a class="link" href={rootUrl('/accounts')}>Accounts</a></p>{/if}
		<h2 class="display h2">Check-in</h2>
		{#if data.checkin}<p>{data.checkin.result === 'claimed' || data.checkin.result === 'already_claimed' ? '✓ Claimed' : `✕ ${data.checkin.result.replace(/_/g, ' ')}`}{data.checkin.reward ? ` · ${data.checkin.reward}` : ''}</p>
		{:else}<p class="muted">Not run yet today (it runs just after the daily reset).</p>{/if}
		{#if data.dailies}
			<h2 class="display h2">In-game dailies</h2>
			{#if data.dailies.result === 'none'}<p class="muted">No run recorded yet.</p>
			{:else}
				<p>{data.dailies.result === 'ok' ? '✓ Done' : data.dailies.result === 'running' ? '… Running' : data.dailies.result === 'skipped' ? '– Skipped' : '✕ Failed'}{data.dailies.durationS ? ` · ${data.dailies.durationS < 60 ? `${data.dailies.durationS} s` : `${Math.round(data.dailies.durationS / 60)} min`}` : ''}{data.dailies.at ? ` · ${new Date(data.dailies.at).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}</p>
				{#if data.dailies.error}<p class="small muted">{data.dailies.error}</p>{/if}
			{/if}
		{/if}
	</section>
	<section class="card pad">
		<h2 class="display h2">Checklist</h2>
		{#each data.checklist as c (c.item)}
			<form method="POST" action="?/tick" use:enhance><input type="hidden" name="item" value={c.item} /><button class="check" aria-pressed={c.done}><span aria-hidden="true">{c.done ? '☑' : '☐'}</span> {c.item}</button></form>
		{/each}
	</section>
	<section class="card pad">
		<h2 class="display h2">Codes</h2>
		{#each data.codes as c (c.code)}
			<div class="row"><button class="chip mono" onclick={() => copy(c.code)} aria-label="Copy {c.code}">{c.code}</button><span class="small grow">{c.rewards}</span>{#if c.redeemed}<span class="tag" style="color:var(--good)">Redeemed</span>{:else if copied === c.code}<span class="tag">Copied</span>{/if}</div>
		{:else}<p class="muted">No active codes.</p>{/each}
	</section>
	<section class="card pad">
		<h2 class="display h2">Ending soon</h2>
		{#each data.ending as e (e.id)}<p class="row small"><b class="grow">{e.name}</b><span class="mono">{left(e.endAt)}</span></p>{:else}<p class="muted">Nothing ends in the next 3 days.</p>{/each}
	</section>
</div>

<style>
	h1 { font-size: 2.6rem; margin: 0 0 12px; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 12px; }
	.pad { padding: 16px; display: flex; flex-direction: column; gap: 6px; }
	.h2 { font-size: 1.3rem; margin: 6px 0 0; }
	.label { display: flex; justify-content: space-between; margin: 0; }
	.row { display: flex; gap: 8px; align-items: center; margin: 0; }
	.grow { flex: 1; }
	.check { background: none; border: 0; color: var(--ink); font: inherit; cursor: pointer; padding: 4px 0; text-align: left; }
	.check[aria-pressed='true'] { color: var(--muted); text-decoration: line-through; }
	.muted { color: var(--muted); }
	.small { font-size: 0.82rem; }
</style>
