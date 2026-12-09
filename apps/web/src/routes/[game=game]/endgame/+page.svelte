<!-- Endgame: suggested teams per mode (no agent in two teams), your assignments, your history and the meta. -->
<script lang="ts">
	import { Icon } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const name = (id: string) => data.chars[id]?.name ?? id;
	const modes = $derived([
		['Shiyu Defense', 'two teams, sides A and B', data.shiyu, 'shiyu'],
		['Deadly Assault', 'three teams, one per boss', data.assault, 'assault']
	] as const);
</script>

<h1 class="display">Endgame</h1>
<div class="grid">
	{#each modes as [label, hint, pick, key] (key)}
		<section class="card pad">
			<h2 class="display h2">{label} <span class="muted small">{hint}</span></h2>
			{#each pick?.teams ?? [] as tm, i (tm.ids.join())}
				<div class="team card-2">
					<span class="label">{key === 'shiyu' ? `Side ${'AB'[i]}` : `Boss ${i + 1}`}</span>
					<span class="mono score">{tm.total}</span>
					{#each tm.ids as id (id)}<Icon src={data.chars[id]?.iconUrl ?? null} name={name(id)} size={36} />{/each}
					<a class="link" href="{data.base}/team?ids={tm.ids.join(',')}">{tm.ids.map(name).join(' · ')}</a>
				</div>
			{:else}<p class="muted">Not enough owned agents for a full set yet.</p>{/each}
			{#each data.assigned.filter((s) => s.assignedTo?.startsWith(key)) as s (s.id)}
				<p class="small">Your {s.assignedTo}: {s.members.map(name).join(' · ')}</p>
			{/each}
		</section>
	{/each}
</div>

<section class="card pad">
	<h2 class="display h2">Your results</h2>
	{#each data.runs as r (r.mode + r.cycleId)}
		<div class="row"><span class="tag" style="color:var(--accent)">{r.mode}</span><span class="mono">{r.startAt?.slice(0, 10) ?? '—'}</span><span>{r.mode === 'shiyu' ? ((r.summary as { cleared?: boolean }).cleared ? 'Cleared the last floor' : 'Not cleared') : `Score ${(r.summary as { totalScore?: number }).totalScore ?? 0}, ${(r.summary as { rankPercent?: string }).rankPercent ?? ''}`}</span></div>
	{:else}<p class="muted">Link HoYoLAB on the Accounts page to see your Shiyu Defense and Deadly Assault results.</p>{/each}
</section>

<section class="card pad">
	<h2 class="display h2">Most used this cycle</h2>
	{#each data.usage as u (u.stage + u.members.join())}
		<div class="row"><span class="mono score">{u.appearance}%</span><span class="label">{u.stage}</span>{#each u.members as id (id)}<Icon src={data.chars[id]?.iconUrl ?? null} name={name(id)} size={28} />{/each}<span class="small">{u.members.map(name).join(' · ')}</span></div>
	{:else}<p class="muted">No usage data yet.</p>{/each}
</section>

<style>
	h1 { font-size: 2.6rem; margin: 0 0 12px; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); gap: 12px; margin-bottom: 12px; }
	.pad { padding: 16px; display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; }
	.grid .pad { margin-bottom: 0; }
	.h2 { font-size: 1.3rem; margin: 0 0 6px; }
	.team, .row { display: flex; gap: 8px; align-items: center; padding: 6px 8px; flex-wrap: wrap; }
	.score { color: var(--accent); font-weight: 700; min-width: 44px; }
	.muted { color: var(--muted); }
	.small { font-size: 0.8rem; }
</style>
