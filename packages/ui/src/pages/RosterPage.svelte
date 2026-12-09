<!-- Agents page (6.4 #1, 6.11): every agent with Show / Sort / Filter controls kept in the URL query, and
     wanted / planned / with-W-Engine toggles. Toggles are plain form posts (progressively enhanced). -->
<script lang="ts">
	import type { Action } from 'svelte/action';
	import CharacterTile from '../components/CharacterTile.svelte';
	import type { CharacterCard } from '../data/views';

	let {
		cards,
		query,
		base,
		enhance = () => {}
	}: { cards: CharacterCard[]; query: URLSearchParams; base: string; enhance?: Action<HTMLFormElement> } = $props();

	const SHOW = ['all', 'owned', 'not-owned', 'wanted'] as const;
	const SORT = ['newest', 'name', 'rank', 'tier', 'mindscape', 'attribute', 'specialty'] as const;
	const TIER_ORDER = ['T0', 'T0.5', 'T1', 'T1.5', 'T2', 'T3'];

	const show = $derived((query.get('show') ?? 'all') as (typeof SHOW)[number]);
	const sort = $derived((query.get('sort') ?? 'newest') as (typeof SORT)[number]);
	const reverse = $derived(query.get('rev') === '1');
	const attr = $derived(query.getAll('attr'));
	const spec = $derived(query.getAll('spec'));
	const rank = $derived(query.getAll('rank'));
	const faction = $derived(query.getAll('faction'));

	const attributes = $derived([...new Set(cards.map((c) => c.attributeVariant ?? c.attribute))].sort());
	const specialties = $derived([...new Set(cards.map((c) => c.role))].sort());
	const factions = $derived([...new Set(cards.map((c) => c.faction).filter(Boolean) as string[])].sort());

	/** A link to this page with one query value changed (or toggled, for multi-value filters). */
	function withQuery(key: string, value: string | null, multi = false) {
		const q = new URLSearchParams(query);
		if (multi) {
			const cur = q.getAll(key);
			q.delete(key);
			for (const v of cur.includes(value ?? '') ? cur.filter((x) => x !== value) : [...cur, value ?? '']) q.append(key, v);
		} else if (value === null) q.delete(key);
		else q.set(key, value);
		const s = q.toString();
		return s ? `?${s}` : '?';
	}
	const clearHref = $derived(withQuery('x', null).replace(/(attr|spec|rank|faction)=[^&]*&?/g, ''));

	const visible = $derived.by(() => {
		const out = cards.filter(
			(c) =>
				(show === 'all' || (show === 'owned' && c.owned) || (show === 'not-owned' && !c.owned) || (show === 'wanted' && c.wanted)) &&
				(!attr.length || attr.includes(c.attributeVariant ?? c.attribute)) &&
				(!spec.length || spec.includes(c.role)) &&
				(!rank.length || rank.includes(c.rarity)) &&
				(!faction.length || (c.faction !== null && faction.includes(c.faction)))
		);
		const tierIdx = (t: string | null) => (t ? TIER_ORDER.indexOf(t) : 99);
		const by: Record<string, (a: CharacterCard, b: CharacterCard) => number> = {
			newest: () => 0, // cards arrive in release order
			name: (a, b) => a.name.localeCompare(b.name),
			rank: (a, b) => a.rarity.localeCompare(b.rarity),
			tier: (a, b) => tierIdx(a.tier) - tierIdx(b.tier),
			mindscape: (a, b) => (b.rank ?? -1) - (a.rank ?? -1),
			attribute: (a, b) => a.attribute.localeCompare(b.attribute),
			specialty: (a, b) => a.role.localeCompare(b.role)
		};
		const cmp = by[sort] ?? by.newest;
		// Ties break by name so the order is stable.
		const sorted = [...out].sort((a, b) => (cmp?.(a, b) ?? 0) || (sort === 'newest' ? 0 : a.name.localeCompare(b.name)));
		return reverse ? sorted.reverse() : sorted;
	});
	const ownedCount = $derived(cards.filter((c) => c.owned).length);
</script>

<header class="head">
	<h1 class="display">Agents</h1>
	<p class="muted">{ownedCount} owned of {cards.length}</p>
</header>

<nav class="controls card" aria-label="Show, sort and filter">
	<div class="group">
		<span class="label">Show</span>
		{#each SHOW as s (s)}<a class="chip" aria-current={(show === s) ? 'true' : undefined} href={withQuery('show', s === 'all' ? null : s)}>{s.replace('-', ' ')}</a>{/each}
	</div>
	<div class="group">
		<span class="label">Sort</span>
		{#each SORT as s (s)}<a class="chip" aria-current={(sort === s) ? 'true' : undefined} href={withQuery('sort', s === 'newest' ? null : s)}>{s}</a>{/each}
		<a class="chip" aria-current={(reverse) ? 'true' : undefined} href={withQuery('rev', reverse ? null : '1')} aria-label="Reverse order">⇅</a>
	</div>
	<div class="group">
		<span class="label">Attribute</span>
		{#each attributes as a (a)}<a class="chip" aria-current={(attr.includes(a)) ? 'true' : undefined} href={withQuery('attr', a, true)}>{a}</a>{/each}
	</div>
	<div class="group">
		<span class="label">Specialty</span>
		{#each specialties as s (s)}<a class="chip" aria-current={(spec.includes(s)) ? 'true' : undefined} href={withQuery('spec', s, true)}>{s}</a>{/each}
		<span class="label" style="margin-left:12px">Rank</span>
		{#each ['S', 'A'] as r (r)}<a class="chip" aria-current={(rank.includes(r)) ? 'true' : undefined} href={withQuery('rank', r, true)}>{r}</a>{/each}
	</div>
	{#if factions.length}
		<details class="group">
			<summary class="label">Faction {faction.length ? `(${faction.length})` : ''}</summary>
			{#each factions as f (f)}<a class="chip" aria-current={(faction.includes(f)) ? 'true' : undefined} href={withQuery('faction', f, true)}>{f}</a>{/each}
		</details>
	{/if}
	{#if attr.length || spec.length || rank.length || faction.length}<a class="link" href={clearHref}>Clear filters</a>{/if}
</nav>

<ul class="grid">
	{#each visible as c (c.id)}
		<li>
			<CharacterTile {c} href="{base}/agent/{c.id}" />
			<form method="POST" action="{base}/roster?/wish" use:enhance class="toggles">
				<input type="hidden" name="id" value={c.id} />
				<button class="chip" name="field" value="wanted" aria-pressed={c.wanted}>Wanted</button>
				<button class="chip" name="field" value="planned" aria-pressed={c.planned}>Planned</button>
				<button class="chip" name="field" value="withWeapon" aria-pressed={c.withWeapon} title="Also plan the signature W-Engine">+W</button>
			</form>
		</li>
	{:else}
		<li class="muted">No agents match these filters.</li>
	{/each}
</ul>

<style>
	.head { display: flex; align-items: baseline; gap: 16px; margin-bottom: 12px; }
	h1 { font-size: 2.6rem; margin: 0; }
	.muted { color: var(--muted); }
	.controls { display: flex; flex-direction: column; gap: 8px; padding: 12px; margin-bottom: 16px; }
	.group { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
	.group .label { min-width: 72px; }
	.chip { text-decoration: none; text-transform: capitalize; }
	.grid { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 10px; }
	.toggles { display: flex; gap: 4px; margin-top: 4px; }
	.toggles .chip { cursor: pointer; font-size: 0.7rem; }
</style>
