<!-- Settings: data sources with "sync now", beta data, automation, income sources, calendar link, profiles. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	let busy = $state('');
	async function sync(job: string) {
		busy = job;
		await fetch(`/api/sync/${job}`, { method: 'POST' });
		setTimeout(() => {
			busy = '';
			invalidateAll();
		}, 3000);
	}
	const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
	const JOBS = ['news', 'codes', 'meta', 'static', 'catalog', 'notes', 'roster', 'endgame', 'checkin', 'engine'];
</script>

<svelte:head><title>Settings · Gacha Planner</title></svelte:head>

<main id="main" class="wrap">
	<a class="link" href="/">← All games</a>
	<h1 class="display">Settings</h1>

	<section class="card pad">
		<h2 class="display h2">Data sources</h2>
		<table>
			<thead><tr><th scope="col">Source</th><th scope="col">Status</th><th scope="col">Last good</th><th scope="col">Last problem</th></tr></thead>
			<tbody>
				{#each data.sources as s (s.source)}
					<tr><td>{s.source}</td><td><span class="tag" style="color:{s.status === 'ok' ? 'var(--good)' : 'var(--warn)'}">{s.status}</span></td><td class="mono">{when(s.lastOk)}</td><td class="small">{s.lastError ? `${when(s.lastErrorAt)} · ${s.lastError.slice(0, 140)}` : ''}</td></tr>
				{:else}<tr><td colspan="4" class="muted">Nothing has synced yet. Start the worker, or press a sync button below.</td></tr>{/each}
			</tbody>
		</table>
		<h3 class="label">Jobs</h3>
		<div class="jobs">
			{#each JOBS as j (j)}
				{@const last = data.jobs.find((x) => x.name === j)}
				<div class="card-2 job"><b>{j}</b><span class="small muted">{last ? `${last.status} · ${when(last.finishedAt)}` : 'never run'}</span><button class="btn-ghost btn" disabled={busy === j} onclick={() => sync(j)}>{busy === j ? 'Started…' : 'Sync now'}</button></div>
			{/each}
		</div>
	</section>

	<div class="grid">
		<section class="card pad">
			<h2 class="display h2">Options</h2>
			{#each [['beta', 'Beta data', 'Show next-version data marked BETA (may change).', data.settings.beta], ['autoRedeem', 'Auto-redeem codes', 'Redeem new codes on your linked accounts.', data.settings.autoRedeem], ['mimo', 'HoYoLAB Mimo', 'Finish and claim Mimo tasks that need no in-game action.', data.settings.mimo]] as const as [key, label, hint, on] (key)}
				<form method="POST" action="?/toggle" use:enhance class="opt"><input type="hidden" name="key" value={key} /><button class="chip" aria-pressed={on}>{on ? 'On' : 'Off'}</button><div><b>{label}</b><p class="small muted">{hint}</p></div></form>
			{/each}
		</section>
		<section class="card pad">
			<h2 class="display h2">Income counted in plans</h2>
			{#each data.recurring as r (r.id)}
				<form method="POST" action="?/income" use:enhance class="opt"><input type="hidden" name="id" value={r.id} /><button class="chip" aria-pressed={data.settings.income.includes(r.id)}>{data.settings.income.includes(r.id) ? 'On' : 'Off'}</button><div><b>{r.label}</b><p class="small muted">{r.polychrome ? `${r.polychrome} Polychrome` : ''}{r.tapes ? `${r.tapes} tapes` : ''} per {r.every} · estimate · {r.note}</p></div></form>
			{/each}
		</section>
	</div>

	<div class="grid">
		<section class="card pad">
			<h2 class="display h2">Calendar link</h2>
			{#if data.settings.icalToken}<input class="input mono" readonly value="/api/ical/{data.settings.icalToken}.ics" aria-label="Calendar path" />{/if}
			<form method="POST" action="?/ical" use:enhance><button class="btn">{data.settings.icalToken ? 'Make a new link (the old one stops working)' : 'Create calendar link'}</button></form>
		</section>
		<section class="card pad">
			<h2 class="display h2">Profiles</h2>
			{#each data.profiles as p (p.id)}
				<form method="POST" action="?/rename" use:enhance class="row"><input type="hidden" name="id" value={p.id} /><input class="input grow" name="name" value={p.name} aria-label="Profile name" /><button class="btn-ghost btn">Rename</button></form>
			{/each}
			<form method="POST" action="?/addProfile" use:enhance class="row"><input class="input grow" name="name" placeholder="New profile name" aria-label="New profile name" /><button class="btn">Add</button></form>
		</section>
	</div>
</main>

<style>
	.wrap { max-width: 1100px; margin: 0 auto; padding: 24px 20px 60px; display: flex; flex-direction: column; gap: 12px; }
	h1 { font-size: 2.6rem; margin: 0; }
	.pad { padding: 16px; display: flex; flex-direction: column; gap: 8px; }
	.h2 { font-size: 1.3rem; margin: 0; }
	table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
	th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
	th { color: var(--muted); font-weight: 600; }
	.jobs { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }
	.job { display: flex; flex-direction: column; gap: 4px; padding: 10px; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); gap: 12px; }
	.opt { display: flex; gap: 10px; align-items: flex-start; }
	.opt p { margin: 2px 0 0; }
	.row { display: flex; gap: 8px; align-items: center; }
	.grow { flex: 1; }
	.muted { color: var(--muted); }
	.small { font-size: 0.8rem; }
</style>
