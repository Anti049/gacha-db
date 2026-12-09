<!-- Dashboard (6.4 #11): the agent on air with your chance, today's essentials, the best squad and pull priority. -->
<script lang="ts">
	import Icon from '../components/Icon.svelte';
	import type { dashboardView } from '../data/views';
	type View = Awaited<ReturnType<typeof dashboardView>>;
	let { v, base }: { v: View; base: string } = $props();
	const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
	const notes = $derived((v.account?.notes ?? null) as { battery?: { current: number; max: number; secondsToFull: number }; engagement?: { current: number; max: number } } | null);
	const chance = (id: string) => v.plan?.targets.find((t) => t.id === id);
</script>

<header class="head">
	<h1 class="display">Dashboard</h1>
	<span class="mono small muted">Data from {new Date(v.syncedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
</header>

<div class="grid">
	<section class="card pad">
		{#each v.onAir.slice(0, 2) as b (b.id)}
			<div class="onair">
				<span class="tag" style="color:var(--accent)">● On air</span>
				{#each b.featured as f (f.id)}
					<div class="row">
						<Icon src={f.iconUrl} name={f.name} rarity="S" size={64} />
						<div><a class="link display name" href="{base}/agent/{f.id}">{f.name}</a><p class="small muted">{b.channelName} · until {fmt(b.endAt)}</p></div>
						{#if chance(f.id)}<div class="pct"><span class="display big">{Math.round((chance(f.id)?.success ?? 0) * 100)}%</span><span class="small muted">your chance</span></div>{/if}
					</div>
				{/each}
			</div>
		{:else}<p class="muted">No agent banner on air in the data yet.</p>{/each}
		<a class="link" href="{base}/pulls">Plan pulls →</a>
	</section>

	<section class="card pad">
		<h2 class="display h2">Today</h2>
		{#if notes?.battery}
			<p class="label">Battery Charge <span class="mono">{notes.battery.current} / {notes.battery.max}</span></p>
			<div class="bar"><span style="width:{(notes.battery.current / notes.battery.max) * 100}%"></span></div>
			{#if notes.engagement}<p class="label">Daily activity <span class="mono">{notes.engagement.current} / {notes.engagement.max}</span></p><div class="bar"><span style="width:{(notes.engagement.current / notes.engagement.max) * 100}%"></span></div>{/if}
		{:else}<p class="muted">Link HoYoLAB on the Accounts page for Battery and daily activity.</p>{/if}
		<a class="link" href="{base}/today">Open Today →</a>
	</section>

	<section class="card pad">
		<div class="row between"><h2 class="display h2">Best squad</h2>{#if v.best}<span class="display big">{v.best.total}</span>{/if}</div>
		{#if v.best}
			{#each v.best.members as m (m.id)}<div class="row"><Icon src={m.iconUrl} name={m.name} size={36} /><a class="link" href="{base}/agent/{m.id}">{m.name}</a>{#if m.tier}<span class="tag" style="color:var(--accent)">{m.tier}</span>{/if}</div>{/each}
			<a class="link" href="{base}/team?ids={v.best.ids.join(',')}">Open in Team Builder →</a>
		{:else}<p class="muted">No teams yet: sync your roster.</p>{/if}
	</section>
</div>

<section class="card pad">
	<h2 class="display h2">Pull priority</h2>
	{#each v.priority as p, i (p.id)}
		<div class="row prio"><span class="display num">{i + 1}</span><Icon src={p.card.iconUrl} name={p.card.name} size={32} /><a class="link" href="{base}/agent/{p.id}">{p.card.name}</a><span class="small muted">+{p.gain} to your best teams{p.duplicate ? ' (Mindscape)' : ''} · ~{p.expectedPulls} pulls</span></div>
	{:else}<p class="muted">Nothing to rank yet.</p>{/each}
</section>

<style>
	.head { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 12px; }
	h1 { font-size: 2.6rem; margin: 0; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; margin-bottom: 12px; }
	.pad { padding: 16px; display: flex; flex-direction: column; gap: 8px; }
	.h2 { font-size: 1.3rem; margin: 0; }
	.row { display: flex; gap: 10px; align-items: center; }
	.between { justify-content: space-between; }
	.name { font-size: 1.4rem; }
	.big { font-size: 2.4rem; color: var(--accent); line-height: 1; }
	.pct { margin-left: auto; text-align: right; display: flex; flex-direction: column; }
	.num { color: var(--accent); font-size: 1.4rem; min-width: 20px; }
	.prio { padding: 6px 0; border-bottom: 1px solid var(--line); }
	.muted { color: var(--muted); }
	.small { font-size: 0.8rem; }
	.label { display: flex; justify-content: space-between; margin: 4px 0 0; }
	.onair { display: flex; flex-direction: column; gap: 6px; }
</style>
