<!-- Database (6.11): items of one kind with search and filters on the left, the selected item on the right
     (refinement selector for W-Engines, set pieces for discs) and the agents recommended for it. -->
<script lang="ts">
	import Icon from '../components/Icon.svelte';
	import type { databaseView } from '../data/views';
	type View = Awaited<ReturnType<typeof databaseView>>;
	let { v, base }: { v: View; base: string } = $props();

	const KINDS = [['weapons', 'W-Engines'], ['discs', 'Drive Discs'], ['bangboo', 'Bangboo'], ['materials', 'Materials']] as const;
	let search = $state('');
	let rarity = $state('');
	let type = $state('');
	let refinement = $state(0);
	const types = $derived([...new Set(v.items.map((i) => i.type).filter(Boolean) as string[])].sort());
	const list = $derived(v.items.filter((i) => (!search || i.name.toLowerCase().includes(search.toLowerCase())) && (!rarity || i.rarity === rarity) && (!type || i.type === type)));
	const s = $derived(v.selected);
	const d = $derived((s?.detail ?? {}) as Record<string, unknown>);
	const refinements = $derived((d.refinements as string[] | undefined) ?? []);
	const effect = $derived(refinements[refinement] ?? (d.effect as string | undefined) ?? '');
</script>

<h1 class="display">Database</h1>
<nav class="kinds" aria-label="Kinds">{#each KINDS as [k, label] (k)}<a class="chip" aria-current={(v.kind === k) ? 'true' : undefined} href="{base}/database/{k}">{label}</a>{/each}</nav>

<div class="cols">
	<aside class="card side">
		<input class="input" type="search" placeholder="Search" aria-label="Search" bind:value={search} />
		<div class="row">
			<select class="input" bind:value={rarity} aria-label="Rank"><option value="">All ranks</option><option>S</option><option>A</option><option>B</option></select>
			{#if types.length}<select class="input" bind:value={type} aria-label="Type"><option value="">All types</option>{#each types as t (t)}<option>{t}</option>{/each}</select>{/if}
		</div>
		<ul>
			{#each list as i (i.id)}
				<li><a href="{base}/database/{v.kind}/{i.id}" class="item" aria-current={s?.id === i.id ? 'page' : undefined}><Icon src={i.iconUrl} name={i.name} rarity={i.rarity} size={32} /><span>{i.name}</span></a></li>
			{:else}<li class="muted">Nothing here yet: the catalog syncs weekly.</li>{/each}
		</ul>
	</aside>

	{#if s}
		<section class="card main">
			<header class="row">
				<Icon src={s.iconUrl} name={s.name} rarity={s.rarity} size={96} />
				<div>
					<h2 class="display h2">{s.name}</h2>
					<p class="muted">{s.rarity ? `${s.rarity}-rank` : ''}{s.type ? ` · ${s.type}` : ''}{v.ownedSelected ? ' · You own this' : ''}</p>
				</div>
			</header>
			{#if v.kind === 'weapons'}
				{#if d.effectName}<h3 class="label">{d.effectName as string}</h3>{/if}
				{#if refinements.length}<div class="row">{#each refinements as _, r (r)}<button class="chip" aria-pressed={refinement === r} onclick={() => (refinement = r)}>R{r + 1}</button>{/each}</div>{/if}
				<p class="prose-kit">{effect || 'No effect text yet.'}</p>
				{#if !refinements.length && effect}<p class="small muted">Shown at R1.</p>{/if}
				{#if (d.stats as unknown[] | undefined)?.length}<table><tbody>{#each d.stats as { label: string; value: string }[] as st (st.label)}<tr><th scope="row">{st.label}</th><td class="mono">{st.value}</td></tr>{/each}</tbody></table>{/if}
			{:else if v.kind === 'discs'}
				<p class="label">2-piece</p><p class="prose-kit">{d.twoPiece as string}</p>
				<p class="label">4-piece</p><p class="prose-kit">{d.fourPiece as string}</p>
			{:else if v.kind === 'bangboo'}
				{#each (d.skills as { name: string; text: string }[] | undefined) ?? [] as sk (sk.name)}<p class="label">{sk.name}</p><p class="prose-kit">{sk.text}</p>{/each}
			{:else}
				<p class="label">Where to get it</p><ul>{#each (d.obtain as string[] | undefined) ?? [] as o (o)}<li>{o}</li>{/each}</ul>
			{/if}
			<h3 class="display h3">{v.kind === 'materials' ? 'Needed by' : 'Recommended for'}</h3>
			<div class="recs">
				{#each v.recommended as r (r.id + r.position)}<a class="card-2 rec" href="{base}/agent/{r.id}"><Icon src={r.iconUrl} name={r.name} size={32} /><span>{r.name}</span><span class="mono">{r.position}</span></a>{:else}<p class="muted">No build recommends it.</p>{/each}
			</div>
		</section>
	{/if}
</div>

<style>
	h1 { font-size: 2.6rem; margin: 0 0 8px; }
	.kinds { display: flex; gap: 6px; margin-bottom: 12px; }
	.kinds .chip { text-decoration: none; }
	.cols { display: grid; grid-template-columns: 320px 1fr; gap: 12px; align-items: start; }
	@media (max-width: 900px) { .cols { grid-template-columns: 1fr; } }
	.side { padding: 12px; display: flex; flex-direction: column; gap: 8px; max-height: 80vh; overflow: auto; }
	.side ul { list-style: none; padding: 0; margin: 0; }
	.item { display: flex; gap: 8px; align-items: center; padding: 4px; border-radius: 6px; color: inherit; text-decoration: none; font-size: 0.88rem; }
	.item[aria-current='page'], .item:hover { background: var(--surface-2); outline: 1px solid var(--accent); }
	.row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
	.main { padding: 16px; display: flex; flex-direction: column; gap: 8px; }
	.h2 { font-size: 2rem; margin: 0; }
	.h3 { font-size: 1.2rem; margin: 12px 0 0; }
	.recs { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 6px; }
	.rec { display: flex; gap: 8px; align-items: center; padding: 6px; text-decoration: none; color: inherit; }
	.rec .mono { margin-left: auto; color: var(--accent); }
	.muted { color: var(--muted); }
	.small { font-size: 0.8rem; }
	th { text-align: left; color: var(--muted); font-weight: 500; padding: 4px 16px 4px 0; }
</style>
