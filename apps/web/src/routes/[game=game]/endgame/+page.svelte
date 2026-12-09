<!--
  Endgame, as the mockup (ZZZ-Endgame.dc.html): Shiyu Defense stages and Deadly Assault bosses as cards,
  each with the squad to send (no agent twice in a mode), the stage's meta team and where yours ranks,
  then this phase's results from your HoYoLAB sign-in.
-->
<script lang="ts">
	import { MetaLine, Tile } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const name = (id: string) => data.chars[id]?.name ?? id;
	const attr = (id: string) => data.chars[id]?.attribute ?? null;
	const lastShiyu = $derived(data.runs.find((r) => r.mode === 'shiyu') ?? null);
	const lastAssault = $derived(data.runs.find((r) => r.mode === 'deadly-assault') ?? null);
	const resetDays = $derived(lastShiyu?.endAt ? Math.max(0, Math.ceil((Date.parse(lastShiyu.endAt) - Date.now()) / 86_400_000)) : null);
	type Stage = (typeof data.shiyuStages)[number];
	const sections = $derived([
		{ key: 'shiyu', title: 'Shiyu Defense', hint: [resetDays !== null ? `RESETS IN ${resetDays} DAYS` : null, `${data.shiyuStages.length} STAGES`].filter(Boolean).join(' · '), stages: data.shiyuStages },
		{ key: 'assault', title: 'Deadly Assault', hint: `${data.assaultStages.length} BOSSES · NO AGENT USED TWICE`, stages: data.assaultStages },
	]);
	/** The one-line meta note under a squad: the stage's top team, and where yours ranks. */
	const metaLine = (s: Stage) => {
		if (!s.meta) return 'No usage stats for this stage yet.';
		const top = `Meta: ${s.meta.members.map(name).join(' · ')} ${s.meta.appearance}%`;
		if (s.mine?.rank === 1) return `${top} — that is your squad`;
		if (s.mine) return `${top}; yours is #${s.mine.rank} at ${s.mine.appearance}%`;
		return s.missing.length ? `${top} (you lack ${s.missing.map(name).join(', ')})` : top;
	};
</script>

<header>
	<MetaLine meta={data.meta} />
	<div class="zz-between" style="align-items: flex-end; gap: 12px; flex-wrap: wrap">
		<h1 class="zz-h1" style="margin-top: 4px">Endgame</h1>
		<a class="zz-btn" href="{data.base}/endgame/archive">Archive and stage pages →</a>
	</div>
	<p class="zz-lead" style="max-width: 820px">Which of your squads to send where. Stages, bosses and meta usage come from the synced usage stats; your results come from your HoYoLAB sign-in.</p>
</header>

{#each sections as sec (sec.key)}
	<section aria-labelledby="{sec.key}-h" class="col">
		<div class="zz-titlerow" style="gap: 12px"><h2 id="{sec.key}-h" class="zz-h2">{sec.title}</h2><span class="zz-monol">{sec.hint}</span></div>
		<div class="cards">
			{#each sec.stages as s (s.stage)}
				<article class="zz-card stage">
					<div class="zz-between" style="align-items: flex-start; gap: 8px">
						<h3 class="sn">{s.stage}</h3>
						{#if !s.squad}<span class="zz-tag" style="background: #ff8a3d; color: #0a0a0a">NO SQUAD</span>{:else if !s.mine && s.meta}<span class="zz-tag" style="background: #ff8a3d; color: #0a0a0a">WEAK MATCH</span>{:else if s.mine?.rank === 1}<span class="zz-tag solid">META</span>{/if}
					</div>
					{#if s.squad}
						<a class="tiles" href="{data.base}/team?ids={s.squad.join(',')}">{#each s.squad as id (id)}<Tile name={name(id)} src={data.chars[id]?.iconUrl ?? null} attribute={attr(id)} size={40} />{/each}</a>
						<strong class="names">{s.squad.map(name).join(' · ')}</strong>
					{:else}
						<p class="zz-sub">Not enough owned agents left for this {sec.key === 'shiyu' ? 'stage' : 'boss'}.</p>
					{/if}
					<p class="zz-sub note">{metaLine(s)}</p>
					{#if s.lead}<span class="zz-monos">ORDER · {s.lead.toUpperCase()}</span>{/if}
					<div class="foot zz-monos">
						{#if s.meta?.avgScore}META AVG {s.meta.avgScore.toLocaleString('en-US')}{:else}META USE {s.meta?.appearance ?? '—'}%{/if}
						{#if s.score !== null} · YOUR SQUAD SCORES {s.score}{/if}
					</div>
				</article>
			{:else}
				<p class="zz-sub">No usage stats for this mode yet: they arrive with the next sync.</p>
			{/each}
		</div>
		{#each data.assigned.filter((a) => a.assignedTo?.startsWith(sec.key)) as a (a.id)}
			<p class="zz-sub" style="margin: 0">Your saved team for {a.assignedTo?.replace(':', ' ')}: {a.members.map(name).join(' · ')}</p>
		{/each}
	</section>
{/each}

<section class="zz-card" aria-labelledby="phase-h">
	<span id="phase-h" class="zz-monos">THIS PHASE · FROM YOUR HOYOLAB SIGN-IN</span>
	{#if lastShiyu || lastAssault}
		<div class="zz-row" style="gap: 28px; margin-top: 8px; flex-wrap: wrap">
			{#if lastShiyu}<span>Shiyu Defense: <b>{(lastShiyu.summary as { cleared?: boolean }).cleared ? 'cleared the last floor' : 'not cleared yet'}</b></span>{/if}
			{#if lastAssault}<span>Deadly Assault: <b>{((lastAssault.summary as { totalScore?: number }).totalScore ?? 0).toLocaleString('en-US')}</b> points{(lastAssault.summary as { totalStars?: number }).totalStars ? `, ${(lastAssault.summary as { totalStars?: number }).totalStars} ★` : ''}{(lastAssault.summary as { rankPercent?: string }).rankPercent ? ` · top ${(lastAssault.summary as { rankPercent?: string }).rankPercent}` : ''}</span>{/if}
		</div>
	{:else}
		<p style="margin: 8px 0 0">Your results appear here after the next sync once HoYoLAB is linked on Accounts &amp; imports.</p>
	{/if}
</section>

<style>
	.col { display: flex; flex-direction: column; gap: 14px; }
	.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 14px; }
	.stage { display: flex; flex-direction: column; gap: 10px; }
	.sn { margin: 0; font: 400 28px Anton, sans-serif; color: #f1f1ec; }
	.tiles { display: flex; gap: 6px; }
	.names { font-size: 16px; color: #f1f1ec; }
	.note { margin: 0; font-size: 13px; }
	.foot { border-top: 1px solid #2c2c2c; padding-top: 12px; margin-top: auto; }
</style>
