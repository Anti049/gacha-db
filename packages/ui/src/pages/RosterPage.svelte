<!--
  Agents, as the mockup (ZZZ-Agents.dc.html): a filter panel (search, show, sort with direction, attribute,
  specialty, rank, faction) kept in the URL query, then a grid of cut-corner agent cards. Each filter is a
  single choice: picking the active one again clears it. Every card opens that agent's page, where the
  wanted / planned toggles live.
-->
<script lang="ts">
	import MetaLine from '../components/MetaLine.svelte';
	import { attributeColor, monogram as mono } from '../data/colors';
	import type { CharacterCard } from '../data/views';

	let {
		cards,
		query,
		base,
		meta = null,
	}: { cards: CharacterCard[]; query: URLSearchParams; base: string; meta?: { version: string | null; syncedAt: string } | null } = $props();

	const SHOW = [['all', 'All'], ['owned', 'Owned'], ['not-owned', 'Not owned'], ['wanted', 'Wanted']] as const;
	const SORT = [['newest', 'Newest'], ['name', 'Name'], ['rank', 'Rank'], ['tier', 'Tier'], ['mindscape', 'Mindscape'], ['attribute', 'Attribute'], ['specialty', 'Specialty']] as const;
	const TIER_ORDER = ['T0', 'T0.5', 'T1', 'T1.5', 'T2', 'T3'];
	const SPEC_ORDER = ['Attack', 'Stun', 'Anomaly', 'Support', 'Defense', 'Rupture', 'Armorer'];

	const show = $derived(query.get('show') ?? 'all');
	const sort = $derived(query.get('sort') ?? 'newest');
	const reverse = $derived(query.get('rev') === '1');
	const q = $derived((query.get('q') ?? '').trim().toLowerCase());
	const attr = $derived(query.get('attr'));
	const spec = $derived(query.get('spec'));
	const rank = $derived(query.get('rank'));
	const faction = $derived(query.get('faction'));

	const attrOf = (c: CharacterCard) => c.attributeVariant ?? c.attribute;
	const attributes = $derived([...new Set(cards.map(attrOf))].sort());
	const specialties = $derived([...new Set(cards.map((c) => c.role))].sort((a, b) => SPEC_ORDER.indexOf(a) - SPEC_ORDER.indexOf(b)));
	const factions = $derived([...new Set(cards.map((c) => c.faction).filter(Boolean) as string[])].sort());

	/** A link to this page with one query value set, or cleared when it is already the value (or null). */
	function withQuery(key: string, value: string | null, toggle = false) {
		const next = new URLSearchParams(query);
		if (value === null || (toggle && next.get(key) === value)) next.delete(key);
		else next.set(key, value);
		const s = next.toString();
		return s ? `?${s}` : '?';
	}
	const active = $derived([attr, spec, rank, faction].filter(Boolean).length + (show !== 'all' ? 1 : 0));
	const clearHref = $derived.by(() => {
		const next = new URLSearchParams(query);
		for (const k of ['show', 'attr', 'spec', 'rank', 'faction']) next.delete(k);
		const s = next.toString();
		return s ? `?${s}` : '?';
	});

	const visible = $derived.by(() => {
		const out = cards.filter(
			(c) =>
				(show === 'all' || (show === 'owned' && c.owned) || (show === 'not-owned' && !c.owned) || (show === 'wanted' && c.wanted)) &&
				(!q || c.name.toLowerCase().includes(q)) &&
				(!attr || attrOf(c) === attr) &&
				(!spec || c.role === spec) &&
				(!rank || c.rarity === rank) &&
				(!faction || c.faction === faction),
		);
		const tierIdx = (t: string | null) => (t ? TIER_ORDER.indexOf(t) : 99);
		const by: Record<string, (a: CharacterCard, b: CharacterCard) => number> = {
			newest: () => 0, // cards arrive in release order
			name: (a, b) => a.name.localeCompare(b.name),
			rank: (a, b) => a.rarity.localeCompare(b.rarity),
			tier: (a, b) => tierIdx(a.tier) - tierIdx(b.tier),
			mindscape: (a, b) => (b.rank ?? -1) - (a.rank ?? -1),
			attribute: (a, b) => attrOf(a).localeCompare(attrOf(b)),
			specialty: (a, b) => SPEC_ORDER.indexOf(a.role) - SPEC_ORDER.indexOf(b.role),
		};
		const cmp = by[sort] ?? by.newest;
		// Ties break by name so the order is stable.
		const sorted = [...out].sort((a, b) => (cmp?.(a, b) ?? 0) || (sort === 'newest' ? 0 : a.name.localeCompare(b.name)));
		return reverse ? sorted.reverse() : sorted;
	});
	const ownedCount = $derived(cards.filter((c) => c.owned).length);
	const wantedCount = $derived(cards.filter((c) => c.wanted).length);
</script>

<header class="zz-between" style="align-items: flex-end; gap: 12px">
	<div><MetaLine {meta} /><h1 class="zz-h1" style="margin-top: 4px">Agents</h1></div>
	<span class="zz-tag solid" style="font-size: 12px; padding: 5px 10px">{ownedCount} OF {cards.length} OWNED · {wantedCount} WANTED</span>
</header>

<section aria-label="Sort and filter" class="panel">
	<div class="row">
		<form method="GET" class="grp">
			<label class="lbl" for="agent-q">SEARCH</label>
			{#each [...query.entries()].filter(([k]) => k !== 'q') as [k, v] (k + v)}<input type="hidden" name={k} value={v} />{/each}
			<input id="agent-q" class="zz-input" type="search" name="q" placeholder="Agent name…" value={query.get('q') ?? ''} style="width: 220px" />
		</form>
		<div class="grp"><span class="lbl">SHOW</span><div role="group" aria-label="Show" class="btns">
			{#each SHOW as [v, l] (v)}<a class="fb" aria-current={show === v ? 'true' : undefined} href={withQuery('show', v === 'all' ? null : v)}>{l}</a>{/each}
		</div></div>
		<div class="grp"><span class="lbl">SORT BY</span><div role="group" aria-label="Sort by" class="btns">
			{#each SORT as [v, l] (v)}<a class="fb" aria-current={sort === v ? 'true' : undefined} href={withQuery('sort', v === 'newest' ? null : v)}>{l}</a>{/each}
			<a class="fb" href={withQuery('rev', reverse ? null : '1')}>{reverse ? 'Reversed ↑' : 'Normal ↓'}</a>
		</div></div>
	</div>
	<div class="grp"><span class="lbl">ATTRIBUTE</span><div role="group" aria-label="Attribute" class="btns">
		{#each attributes as a (a)}<a class="fb attr" aria-current={attr === a ? 'true' : undefined} href={withQuery('attr', a, true)} title={a}><span class="dot" style="background: {attributeColor(a)}"></span>{a}</a>{/each}
	</div></div>
	<div class="row">
		<div class="grp"><span class="lbl">SPECIALTY</span><div role="group" aria-label="Specialty" class="btns">
			{#each specialties as s (s)}<a class="fb" aria-current={spec === s ? 'true' : undefined} href={withQuery('spec', s, true)}>{s}</a>{/each}
		</div></div>
		<div class="grp"><span class="lbl">RANK</span><div role="group" aria-label="Rank" class="btns">
			{#each ['S', 'A'] as r (r)}<a class="fb" aria-current={rank === r ? 'true' : undefined} href={withQuery('rank', r, true)}>{r}</a>{/each}
		</div></div>
	</div>
	{#if factions.length}
		<div class="grp"><span class="lbl">FACTION</span><div role="group" aria-label="Faction" class="btns">
			{#each factions as f (f)}<a class="fb" aria-current={faction === f ? 'true' : undefined} href={withQuery('faction', f, true)}>{f}</a>{/each}
		</div></div>
	{/if}
	<div class="foot">
		<span class="zz-monob zz-lime">{visible.length} of {cards.length} agents</span>
		{#if active}<span class="zz-row" style="gap: 10px"><span class="zz-monos">{active} filter{active === 1 ? '' : 's'} on</span><a class="fb" href={clearHref}>Clear filters</a></span>{/if}
	</div>
</section>

<section aria-label="Agents" class="grid">
	{#each visible as c (c.id)}
		{@const color = attributeColor(c.attributeVariant, c.attribute)}
		<a href="{base}/agent/{c.id}" class="cardlink">
			<article class="agent" style="opacity: {c.owned ? 1 : 0.5}">
				<div class="art" style="background: linear-gradient(160deg, #262626 30%, {color} 160%); border-bottom: 3px solid {color}">
					{#if c.iconUrl}<img src={c.iconUrl} alt="" loading="lazy" />{:else}<span aria-hidden="true">{mono(c.name)}</span>{/if}
				</div>
				<span class="rank" style="background: {c.rarity === 'S' ? '#F5C518' : '#B57BFF'}">{c.rarity}</span>
				{#if c.tier}<span class="tier">{c.tier}</span>{/if}
				{#if c.wanted}<span class="wanted">★ WANTED</span>{/if}
				{#if !c.released}<span class="new">SOON</span>{/if}
				<div class="txt">
					<span class="nm">{c.name}</span>
					<span class="sub">{c.role}{c.faction ? ` · ${c.faction}` : ''}</span>
					<span class="lvl" style="color: {c.owned ? '#D4F34A' : '#8A8A84'}">{c.owned ? `M${c.rank ?? 0} · LV ${c.level ?? '—'}` : 'NOT OWNED'}</span>
				</div>
			</article>
		</a>
	{:else}
		<p class="zz-dim">No agents match these filters.</p>
	{/each}
</section>
<div style="font-size: 12px; color: #a3a39c">Tier badges come from the synced tier list. Every card opens that agent's page.</div>

<style>
	.panel { background: #161616; border: 1px solid #2c2c2c; padding: 18px 20px; display: flex; flex-direction: column; gap: 14px; }
	.row { display: flex; flex-wrap: wrap; gap: 14px 24px; align-items: flex-end; }
	.grp { display: flex; flex-direction: column; gap: 6px; margin: 0; }
	.lbl { font: 700 11px 'JetBrains Mono', monospace; color: #a3a39c; }
	.btns { display: flex; gap: 6px; flex-wrap: wrap; }
	/* Filter buttons: outlined when off, lime when on (attribute buttons keep a dark fill with a lime ring). */
	.fb { min-height: 40px; box-sizing: border-box; display: inline-flex; align-items: center; gap: 6px; padding: 0 12px; border: 1px solid #3a3a3a; background: transparent; color: #f1f1ec !important; font: 600 12px Archivo, sans-serif; text-transform: uppercase; text-decoration: none; }
	.fb[aria-current='true'] { border-color: #d4f34a; background: #d4f34a; color: #0a0a0a !important; font-weight: 700; }
	.fb.attr { padding: 0 10px; background: #0f0f0f; color: #c9c9c2 !important; font-weight: 500; text-transform: none; }
	.fb.attr[aria-current='true'] { border: 2px solid #d4f34a; background: #0f0f0f; color: #f1f1ec !important; font-weight: 600; }
	.dot { width: 12px; height: 12px; border-radius: 50%; }
	.foot { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; align-items: center; border-top: 1px solid #2c2c2c; padding-top: 12px; }
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 16px; }
	.cardlink { display: block; color: inherit !important; text-decoration: none; }
	/* The mockup's agent card: a cut top-right corner, the art on an attribute gradient, badges over it. */
	.agent { position: relative; background: #1e1e1e; clip-path: polygon(0 0, 86% 0, 100% 9%, 100% 100%, 0 100%); display: flex; flex-direction: column; }
	.art { height: 150px; display: flex; align-items: center; justify-content: center; font: 400 54px Anton, sans-serif; color: #f1f1ec; overflow: hidden; }
	.art img { width: 100%; height: 100%; object-fit: cover; object-position: top; }
	.rank { position: absolute; top: 8px; left: 8px; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; font: 400 20px Anton, sans-serif; color: #0a0a0a; }
	.tier { position: absolute; top: 118px; left: 8px; font: 700 10px 'JetBrains Mono', monospace; background: #0a0a0a; color: #d4f34a; padding: 2px 5px; }
	.wanted { position: absolute; top: 40px; left: 8px; font: 700 10px 'JetBrains Mono', monospace; background: #ff8a3d; color: #0a0a0a; padding: 2px 5px; }
	.new { position: absolute; top: 8px; right: 12px; font: 700 10px 'JetBrains Mono', monospace; background: #8ec5ff; color: #0a0a0a; padding: 2px 5px; }
	.txt { padding: 8px 10px 10px; display: flex; flex-direction: column; gap: 3px; }
	.nm { font: 400 17px Anton, sans-serif; text-transform: uppercase; letter-spacing: 0.02em; color: #f1f1ec; }
	.sub { font: 500 11px 'JetBrains Mono', monospace; color: #b9b9b2; }
	.lvl { font: 700 11px 'JetBrains Mono', monospace; }
</style>
