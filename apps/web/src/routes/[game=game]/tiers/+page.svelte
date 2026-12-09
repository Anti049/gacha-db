<!--
  Free S-Rank & Tiers, as the mockup (ZZZ-Free-S-Rank-Tier-List.dc.html). Left: which standard S-rank helps
  your endgame squads most (owned ones count their next Mindscape). Right: agent tiers with your owned agents
  in lime, the lower tiers folded into one line, agents not rated yet, and team tiers from endgame usage.
-->
<script lang="ts">
	import { MetaLine, Tile } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const name = (id: string) => data.chars[id]?.name ?? id;
	const TOP = ['T0', 'T0.5', 'T1'];
	const LOWER = ['T1.5', 'T2', 'T3'];
	let showAll = $state(false);
	const byTier = (tier: string) => [...new Set(data.tiers.filter((r) => r.tier === tier).map((r) => r.characterId))];
	const lower = $derived(LOWER.flatMap(byTier));
	const ownedRank = (id: string) => data.owned[id];
	const BG: Record<string, string> = { T0: '#D4F34A', 'T0.5': '#F1F1EC', T1: '#2A2A2A' };
	const mode = (m: string) => (m === 'shiyu' ? 'Shiyu Defense' : 'Deadly Assault');
</script>

<MetaLine meta={data.meta} />

<div class="zz-cols" style="gap: 24px; align-items: flex-start">
	<section class="col" style="flex: 1 1 520px" aria-labelledby="free-h">
		<h1 id="free-h" class="zz-h1">Free S-Rank pick</h1>
		<div class="zz-row" style="gap: 6px"><span class="zz-btn on">Stable 300-pull selector</span></div>
		<span class="zz-monol">Standard pool · ranked by what each adds to your best endgame squads</span>
		<div class="zz-card" style="padding: 4px 18px">
			{#each data.freepick as p, i (p.id)}
				{@const c = data.chars[p.id]}
				<a class="pick" href="{data.base}/agent/{p.id}">
					<span class="rk">{i + 1}</span>
					<Tile name={name(p.id)} src={c?.iconUrl ?? null} attribute={c?.attribute ?? null} size={44} />
					<span class="grow">
						<b>{name(p.id)}</b> <span class="zz-monos">{p.duplicate ? `owned M${ownedRank(p.id) ?? 0} → M${(ownedRank(p.id) ?? 0) + 1}` : `${c?.attribute ?? ''} · ${c?.role ?? ''}${data.tiers.find((r) => r.characterId === p.id) ? ` · ${data.tiers.find((r) => r.characterId === p.id)?.tier}` : ''}`}</span>
						<span class="zz-sub" style="display: block; font-size: 13px">{p.duplicate ? 'Duplicate: a Mindscape for an agent you own' : p.newTeams.length ? `Opens ${p.newTeams.length} new squad${p.newTeams.length === 1 ? '' : 's'}, e.g. ${p.newTeams[0]?.map(name).join(' · ')}` : 'Fills a gap in your best squads'}</span>
					</span>
					<span class="gain">+{p.gain}</span>
				</a>
			{:else}<p class="zz-sub">The engine has not ranked the pool yet (it runs after the roster sync).</p>{/each}
		</div>
		<p class="zz-sub" style="font-size: 13px; margin: 0">Gain = how much your best Shiyu + Deadly Assault squads improve. Owned agents score their next Mindscape instead.</p>
	</section>

	<section class="col" style="flex: 1 1 620px" aria-labelledby="tiers-h">
		<div class="zz-titlerow" style="gap: 12px">
			<h2 id="tiers-h" class="zz-h2">Agent tiers</h2>
			<span class="zz-monol">{data.source ? `${data.source.source}` : 'Community list'}{data.asOf ? ` · ${new Date(data.asOf).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''} · <span class="zz-lime">■</span> owned</span>
		</div>
		{#each TOP as tier (tier)}
			{@const ids = byTier(tier)}
			{#if ids.length}
				<div class="trow">
					<span class="tl" style="background: {BG[tier]}; color: {tier === 'T1' ? '#F1F1EC' : '#0A0A0A'}">{tier}</span>
					<div class="chips">{#each ids as id (id)}<a class="ch" class:own={ownedRank(id) !== undefined} href="{data.base}/agent/{id}">{name(id)}</a>{/each}</div>
				</div>
			{/if}
		{/each}
		{#if lower.length}
			<div class="trow">
				<span class="tl small">T1.5+</span>
				{#if showAll}
					<div class="chips">{#each lower as id (id)}<a class="ch" class:own={ownedRank(id) !== undefined} href="{data.base}/agent/{id}">{name(id)}</a>{/each}</div>
				{:else}
					<p class="more">{lower.slice(0, 8).map(name).join(', ')}{lower.length > 8 ? ` · ${lower.length - 8} more` : ''} · <button class="lnk" type="button" onclick={() => (showAll = true)}>show all</button></p>
				{/if}
			</div>
		{/if}
		{#if data.unrated.length}<p class="zz-orange" style="margin: 0; font-size: 14px">Not yet rated: {data.unrated.map((c) => c.name).join(', ')} — tiers arrive with the next usage data.</p>{/if}

		<h2 class="zz-h2" style="margin-top: 18px">Team tiers</h2>
		<span class="zz-monol">Share of top endgame clears using that exact squad</span>
		<div class="zz-card" style="padding: 0">
			{#each data.teams as u (u.mode + u.stage + u.members.join())}
				{@const need = u.members.filter((id) => ownedRank(id) === undefined)}
				<div class="team">
					<span class="pct">{u.appearance.toFixed(1)}%</span>
					<span class="tiles">{#each u.members as id (id)}<Tile name={name(id)} src={data.chars[id]?.iconUrl ?? null} attribute={data.chars[id]?.attribute ?? null} size={32} />{/each}</span>
					<span class="grow"><b>{u.members.map(name).join(' · ')}</b><span class="zz-sub" style="display: block; font-size: 13px">{mode(u.mode)} {u.mode === 'shiyu' ? u.stage.replace('Stage ', '') : `· ${u.stage}`}</span></span>
					{#if need.length}<span class="zz-monob zz-orange">NEED {need.length === 1 ? name(need[0] ?? '').toUpperCase() : need.length}</span>{:else}<span class="zz-tag solid">YOU CAN FIELD</span>{/if}
				</div>
			{:else}<p class="zz-sub" style="padding: 16px">No usage stats yet.</p>{/each}
		</div>
	</section>
</div>

<style>
	.col { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
	.grow { flex: 1; min-width: 0; }
	.pick { display: flex; gap: 14px; align-items: center; padding: 14px 0; border-top: 1px solid #2c2c2c; color: #f1f1ec !important; text-decoration: none; }
	.pick:first-child { border-top: 0; }
	.rk { font: 400 40px/1 Anton, sans-serif; color: #d4f34a; width: 30px; }
	.gain { font: 400 28px Anton, sans-serif; color: #d4f34a; }
	.trow { display: flex; background: #141414; border: 1px solid #2c2c2c; }
	.tl { width: 64px; flex: none; display: flex; align-items: center; justify-content: center; font: 400 24px Anton, sans-serif; background: #141414; color: #f1f1ec; }
	.tl.small { font-size: 20px; border-right: 1px solid #2c2c2c; }
	.chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 12px; }
	.ch { border: 1px solid #3a3a3a; padding: 3px 8px; font: 500 13px Archivo, sans-serif; color: #f1f1ec !important; text-decoration: none; }
	.ch.own { background: #d4f34a; border-color: #d4f34a; color: #0a0a0a !important; font-weight: 700; }
	.more { margin: 0; padding: 10px 12px; font-size: 13px; color: #c9c9c2; }
	.lnk { background: none; border: 0; padding: 0; color: #d4f34a; cursor: pointer; font: inherit; }
	.team { display: flex; gap: 14px; align-items: center; padding: 12px 16px; border-top: 1px solid #2c2c2c; color: #f1f1ec; }
	.team:first-child { border-top: 0; }
	.pct { font: 400 26px Anton, sans-serif; width: 80px; }
	.tiles { display: flex; gap: 4px; }
</style>
