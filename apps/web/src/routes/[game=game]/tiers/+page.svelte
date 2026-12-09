<!-- Free S-Rank pick: which standard S rank helps your teams most (owned ones count only their Mindscape).
     Tier list: the community list by tier and role, with its date and source. -->
<script lang="ts">
	import { Icon, ProvenanceBadge } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const name = (id: string) => data.chars[id]?.name ?? id;
	const TIERS = ['T0', 'T0.5', 'T1', 'T1.5', 'T2', 'T3'];
	const roles = $derived([...new Set(data.tiers.map((r) => r.role))]);
</script>

<h1 class="display">Free S-Rank &amp; Tiers</h1>
<section class="card pad">
	<h2 class="display h2">Free S-rank pick</h2>
	{#each data.freepick as p, i (p.id)}
		<div class="row"><span class="display num">{i + 1}</span><Icon src={data.chars[p.id]?.iconUrl ?? null} name={name(p.id)} rarity="S" size={40} /><a class="link" href="{data.base}/agent/{p.id}">{name(p.id)}</a><span class="small muted">{p.duplicate ? `You own them: +${p.gain} for a Mindscape` : `+${p.gain} to your best endgame teams`}</span></div>
	{:else}<p class="muted">The engine has not ranked the pool yet (it runs after the roster sync).</p>{/each}
</section>

<section class="card pad">
	<h2 class="display h2">Tier list</h2>
	{#if data.asOf}<p class="small muted">As of {data.asOf} {#if data.source}<ProvenanceBadge confidence={data.source.confidence} source={data.source.source} /> <a class="link" href={data.source.url} rel="noreferrer">source</a>{/if}</p>{/if}
	<div class="table" style="grid-template-columns: 70px repeat({roles.length}, 1fr)">
		<span></span>{#each roles as r (r)}<span class="label">{r}</span>{/each}
		{#each TIERS as tier (tier)}
			<span class="display tier">{tier}</span>
			{#each roles as r (r)}<span class="cell">{#each data.tiers.filter((x) => x.tier === tier && x.role === r) as x (x.characterId)}<a href="{data.base}/agent/{x.characterId}" title={name(x.characterId)}><Icon src={data.chars[x.characterId]?.iconUrl ?? null} name={name(x.characterId)} size={40} /></a>{/each}</span>{/each}
		{/each}
	</div>
</section>

<style>
	h1 { font-size: 2.6rem; margin: 0 0 12px; }
	.pad { padding: 16px; display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; }
	.h2 { font-size: 1.3rem; margin: 0; }
	.row { display: flex; gap: 10px; align-items: center; padding: 4px 0; border-bottom: 1px solid var(--line); }
	.num { color: var(--accent); font-size: 1.4rem; min-width: 22px; }
	.table { display: grid; gap: 6px; align-items: center; overflow-x: auto; }
	.tier { color: var(--accent); font-size: 1.3rem; }
	.cell { display: flex; flex-wrap: wrap; gap: 4px; min-height: 44px; background: #0f0f0f; border-radius: 6px; padding: 2px; }
	.muted { color: var(--muted); }
	.small { font-size: 0.82rem; margin: 0; }
</style>
