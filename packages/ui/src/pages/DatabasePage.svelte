<!--
  Database, as the mockup (ZZZ-Database.dc.html): kind tabs (plus a link to Agents), a filter panel (search,
  rank, type) with the item list, and the selected item: a header card, its effect (R1–R5 for W-Engines,
  2- and 4-piece for discs, skills for Bangboo, sources for materials), its stats, and the agents it is
  recommended for, ranked the same way as on each agent's page. Story, missions and terms join in 9C.
-->
<script lang="ts">
	import MetaLine from '../components/MetaLine.svelte';
	import Tile from '../components/Tile.svelte';
	import { monogram } from '../data/colors';
	import type { DatabaseItem, databaseView } from '../data/views';
	type View = Omit<Awaited<ReturnType<typeof databaseView>>, 'kind' | 'selected'> & { kind: string; selected: DatabaseItem | null };
	let { v, base, meta = null }: { v: View; base: string; meta?: { version: string | null; syncedAt: string } | null } = $props();

	const KINDS = [
		['weapons', 'W-Engines'],
		['discs', 'Drive Discs'],
		['bangboo', 'Bangboo'],
		['materials', 'Materials'],
		['story', 'Story'],
		['missions', 'Missions'],
		['terms', 'Terms'],
		['enemies', 'Enemies'],
		['systems', 'Systems'],
		['lore', 'NPCs & lore'],
		['banners', 'Banner archive'],
	] as const;
	const KIND_LABEL: Record<string, string> = { weapons: 'W-Engine', discs: 'Drive Disc set', bangboo: 'Bangboo', materials: 'Material', enemies: 'Enemy' };
	/** Phase 9C kinds: wiki text (credited) and the banner archive, rendered as summary + sections. */
	const TEXT_KINDS = new Set(['story', 'missions', 'terms', 'systems', 'lore', 'banners']);
	const isText = $derived(TEXT_KINDS.has(v.kind));
	const REC_TITLE: Record<string, string> = { story: 'Agents in it', missions: 'Agents in it', terms: 'Related agents', systems: 'Related agents', lore: 'Related agents', banners: 'Featured', materials: 'Needed by', enemies: 'Your agents for it' };
	let search = $state('');
	let rarity = $state('');
	let type = $state('');
	let refinement = $state(0);
	const types = $derived([...new Set(v.items.map((i) => i.type).filter(Boolean) as string[])].sort());
	const ranks = $derived([...new Set(v.items.map((i) => i.rarity).filter(Boolean) as string[])].sort());
	const list = $derived(
		v.items.filter(
			(i) =>
				(!search || i.name.toLowerCase().includes(search.toLowerCase()) || JSON.stringify(i.detail ?? {}).toLowerCase().includes(search.toLowerCase())) &&
				(!rarity || i.rarity === rarity) &&
				(!type || i.type === type),
		),
	);
	const s = $derived(v.selected);
	const d = $derived((s?.detail ?? {}) as Record<string, unknown>);
	const refinements = $derived((d.refinements as string[] | undefined) ?? []);
	const effectText = $derived(refinements[refinement] ?? (d.effect as string | undefined) ?? '');
	const stats = $derived(((d.stats as { label: string; value: string }[] | undefined) ?? []).filter((x) => x.value));
	const rankBg = (r: string | null) => (r === 'S' ? '#F5C518' : r === 'A' ? '#B57BFF' : '#8EC5FF');
	const toggle = (cur: string, val: string) => (cur === val ? '' : val);
	$effect(() => {
		// A new item starts at R1.
		void s?.id;
		refinement = 0;
	});
</script>

<header>
	<MetaLine {meta} />
	<h1 class="zz-h1" style="margin-top: 4px">Database</h1>
	<p class="zz-lead" style="max-width: 820px">Every W-Engine, Drive Disc set, Bangboo and material, plus the story, missions and terms, synced each patch and searchable. Each item lists the agents it is recommended for, ranked the same way as on that agent's page.</p>
</header>

<nav class="zz-row" style="gap: 6px; flex-wrap: wrap" aria-label="Kinds">
	{#each KINDS as [k, label] (k)}<a class="zz-btn" class:on={v.kind === k} aria-current={v.kind === k ? 'page' : undefined} href="{base}/database/{k}">{label}</a>{/each}
	<a class="zz-btn" href="{base}/roster" style="margin-left: 8px">Agents →</a>
</nav>

<div class="zz-cols" style="gap: 16px; align-items: flex-start">
	<aside class="zz-card side" style="flex: 0 1 340px">
		<label class="lbl" for="db-q">SEARCH</label>
		<input id="db-q" class="zz-input" type="search" placeholder="Name or effect…" bind:value={search} />
		{#if ranks.length > 1}
			<span class="lbl">RANK</span>
			<div class="btns">{#each ranks as r (r)}<button class="zz-btn" class:on={rarity === r} type="button" onclick={() => (rarity = toggle(rarity, r))}>{r}-rank</button>{/each}</div>
		{/if}
		{#if types.length}
			<span class="lbl">TYPE</span>
			<div class="btns">{#each types as t (t)}<button class="zz-btn" class:on={type === t} type="button" onclick={() => (type = toggle(type, t))}>{t}</button>{/each}</div>
		{/if}
		<span class="zz-monob zz-lime">{list.length} of {v.items.length}</span>
		<ul>
			{#each list as i (i.id)}
				<li>
					<a href="{base}/database/{v.kind}/{i.id}" class="item" class:on={s?.id === i.id} aria-current={s?.id === i.id ? 'page' : undefined}>
						<span class="ic" style="border-color: {rankBg(i.rarity)}">{#if i.iconUrl}<img src={i.iconUrl} alt="" loading="lazy" />{:else}{monogram(i.name)}{/if}</span>
						<span><b>{i.name}</b><span class="zz-monos" style="display: block">{[i.rarity ? `${i.rarity}-rank` : null, i.type].filter(Boolean).join(' · ')}</span></span>
					</a>
				</li>
			{:else}<li class="zz-sub">Nothing here yet: {isText ? 'the wiki syncs weekly' : 'the catalog syncs weekly'}.</li>{/each}
		</ul>
	</aside>

	{#if s}
		<div class="col" style="flex: 1 1 560px">
			<section class="zz-card head">
				<span class="big" style="border-color: {rankBg(s.rarity)}">{#if s.iconUrl}<img src={s.iconUrl} alt="" />{:else}{monogram(s.name)}{/if}</span>
				<div class="col" style="gap: 10px">
					<h2 class="nm">{s.name}</h2>
					<div class="zz-row" style="gap: 8px; flex-wrap: wrap">
						{#if s.rarity}<span class="rk" style="background: {rankBg(s.rarity)}">{s.rarity}</span>{/if}
						<span class="ch b">{s.type ?? KIND_LABEL[v.kind] ?? v.kind}</span>
						{#if d.signatureFor}<a class="ch" href="{base}/agent/{d.signatureFor}">Signature W-Engine</a>{/if}
					</div>
					{#if v.ownedSelected}<span class="zz-monob zz-good">YOU OWN THIS</span>{/if}
				</div>
			</section>

			<div class="zz-cols" style="gap: 16px; align-items: flex-start">
				<div class="col" style="flex: 1.3 1 420px">
					{#if isText}
						<section class="zz-card" aria-labelledby="sum-h">
							<h3 id="sum-h" class="zz-h3">{v.kind === 'banners' ? 'Channel' : 'Summary'}</h3>
							{#if d.summary}<p class="prose">{d.summary as string}</p>{/if}
							{#each (d.sections as { heading: string; text: string }[] | undefined) ?? [] as sec (sec.heading)}<span class="zz-monob" style="display: block; margin-top: 10px">{sec.heading.toUpperCase()}</span><p class="prose">{sec.text}</p>{/each}
							{#each Object.entries((d.facts as Record<string, string> | undefined) ?? {}) as [k, val] (k)}<div class="box"><span>{k.toUpperCase()}</span><b>{val}</b></div>{/each}
							{#if d.url}<span class="zz-monos">{v.kind === 'banners' ? 'FROM THE OFFICIAL NOTICE · ' : d.source === 'hoyowiki' ? 'FROM HOYOWIKI (OFFICIAL) · ' : 'FROM THE ZZZ WIKI · CC BY-SA · '}<a href={d.url as string} target="_blank" rel="noreferrer" style="color: inherit; text-decoration: underline">OPEN THE SOURCE</a></span>{/if}
						</section>
					{:else}
					<section class="zz-card" aria-labelledby="eff-h">
						<h3 id="eff-h" class="zz-h3">{v.kind === 'materials' ? 'Where to get it' : v.kind === 'bangboo' ? 'Skills' : v.kind === 'enemies' ? 'Weaknesses' : 'Effect'}</h3>
						{#if v.kind === 'weapons'}
							{#if refinements.length}<div class="zz-row" style="gap: 6px; margin: 12px 0">{#each refinements as _, r (r)}<button class="zz-btn" class:on={refinement === r} type="button" onclick={() => (refinement = r)}>R{r + 1}</button>{/each}</div>{/if}
							{#if d.effectName}<span class="zz-monob" style="display: block; margin-top: 8px">{(d.effectName as string).toUpperCase()}</span>{/if}
							<p class="prose">{effectText || 'No effect text yet.'}</p>
							{#if !refinements.length && effectText}<p class="zz-sub" style="font-size: 12px; margin: 0">Shown at R1.</p>{/if}
						{:else if v.kind === 'discs'}
							<span class="zz-monob" style="display: block; margin-top: 10px">2-PIECE</span><p class="prose">{d.twoPiece as string}</p>
							<span class="zz-monob" style="display: block">4-PIECE</span><p class="prose">{d.fourPiece as string}</p>
						{:else if v.kind === 'enemies'}
							<div class="zz-row" style="gap: 6px; flex-wrap: wrap; margin-top: 12px">
								{#each (d.weakness as string[] | undefined) ?? [] as w (w)}<span class="tag weak">WEAK · {w.toUpperCase()}</span>{/each}
								{#each (d.resistance as string[] | undefined) ?? [] as w (w)}<span class="tag res">RESISTS · {w.toUpperCase()}</span>{/each}
								{#if !((d.weakness as string[] | undefined)?.length || (d.resistance as string[] | undefined)?.length)}<span class="zz-sub">The wiki lists no weakness or resistance.</span>{/if}
							</div>
							{#each (d.intel as { title: string; text: string }[] | undefined) ?? [] as it (it.title)}<span class="zz-monob" style="display: block; margin-top: 12px">{it.title.toUpperCase()}</span><p class="prose">{it.text}</p>{/each}
						{:else if v.kind === 'bangboo'}
							{#each (d.skills as { name: string; text: string }[] | undefined) ?? [] as sk (sk.name)}<span class="zz-monob" style="display: block; margin-top: 10px">{sk.name.toUpperCase()}</span><p class="prose">{sk.text}</p>{/each}
						{:else}
							<ul class="prose">{#each (d.obtain as string[] | undefined) ?? [] as o (o)}<li>{o}</li>{:else}<li>Not on the wiki yet.</li>{/each}</ul>
						{/if}
					</section>
					{#if stats.length}
						<section class="zz-card" aria-labelledby="det-h">
							<h3 id="det-h" class="zz-h3">Details</h3>
							<div class="boxes">{#each stats as st (st.label)}<div class="box"><span>{st.label.toUpperCase()}</span><b>{st.value}</b></div>{/each}</div>
						</section>
					{/if}
					{/if}
				</div>
				<section class="zz-card" style="flex: 1 1 340px" aria-labelledby="rec-h">
					<h3 id="rec-h" class="zz-h3">{REC_TITLE[v.kind] ?? 'Recommended for'}</h3>
					<span class="zz-monos">{isText ? (v.kind === 'banners' ? 'FROM THE NOTICE' : 'FROM THE WIKI') : v.kind === 'materials' ? 'FROM EACH AGENT’S FULL BUILD' : v.kind === 'enemies' ? 'YOUR ROSTER · HITS A WEAKNESS' : 'FROM EACH AGENT’S BUILD GUIDE'}</span>
					{#each v.recommended as r (r.id + r.position)}
						<a class="rec" href="{base}/agent/{r.id}">
							<Tile name={r.name} src={r.iconUrl} attribute={r.attribute ?? null} size={40} />
							<span class="grow"><b>{r.name}</b>{#if r.note}<span class="zz-monos" style="display: block">{r.note.toUpperCase()}</span>{/if}</span>
							<span class="pos">{r.position}</span>
						</a>
					{:else}<p class="zz-sub" style="margin: 12px 0 0">{isText ? 'No agents listed.' : v.kind === 'enemies' ? 'None of your agents hits a weakness it lists.' : "Not part of any agent's build."}</p>{/each}
				</section>
			</div>
		</div>
	{/if}
</div>

<style>
	.col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
	.grow { flex: 1; min-width: 0; }
	.side { display: flex; flex-direction: column; gap: 10px; max-height: 80vh; overflow: auto; }
	.lbl { font: 700 11px 'JetBrains Mono', monospace; color: #a3a39c; }
	.btns { display: flex; gap: 6px; flex-wrap: wrap; }
	.side ul { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 4px; }
	.item { display: flex; gap: 10px; align-items: center; padding: 6px 8px; color: #f1f1ec !important; text-decoration: none; font-size: 14px; border-left: 3px solid transparent; }
	.item.on { border-left-color: #d4f34a; background: #232323; }
	.item:hover { background: #1f1f1f; }
	.ic { width: 36px; height: 36px; flex: none; border: 1px solid; display: flex; align-items: center; justify-content: center; font: 400 13px Anton, sans-serif; overflow: hidden; background: #0f0f0f; }
	.ic img { width: 100%; height: 100%; object-fit: cover; }
	.head { display: flex; flex-direction: row; gap: 22px; align-items: center; }
	.head .col { align-items: flex-start; }
	.big { width: 120px; height: 120px; flex: none; border: 2px solid; display: flex; align-items: center; justify-content: center; font: 400 48px Anton, sans-serif; overflow: hidden; background: #0f0f0f; }
	.big img { width: 100%; height: 100%; object-fit: cover; }
	.nm { margin: 0; font: 400 44px/1 Anton, sans-serif; text-transform: uppercase; color: #f1f1ec; }
	.rk { width: 30px; height: 34px; display: inline-flex; align-items: center; justify-content: center; font: 400 18px Anton, sans-serif; color: #0a0a0a; }
	.ch { min-height: 34px; box-sizing: border-box; display: inline-flex; align-items: center; padding: 0 12px; border: 1px solid #3a3a3a; font: 500 13px Archivo, sans-serif; color: #c9c9c2 !important; text-decoration: none; }
	.ch.b { font-weight: 700; color: #f1f1ec !important; }
	.prose { margin: 10px 0; line-height: 1.55; color: #f1f1ec; white-space: pre-line; font-size: 14px; }
	.boxes { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; margin-top: 12px; }
	.box { border: 1px solid #2c2c2c; background: #0f0f0f; padding: 10px 12px; display: flex; flex-direction: column; gap: 4px; }
	.box span { font: 600 10px 'JetBrains Mono', monospace; color: #a3a39c; }
	.box b { font: 700 15px Archivo, sans-serif; color: #f1f1ec; }
	.rec { display: flex; gap: 12px; align-items: center; padding: 12px 0; border-top: 1px solid #2c2c2c; color: #f1f1ec !important; text-decoration: none; margin-top: 4px; }
	.pos { font: 400 26px Anton, sans-serif; color: #d4f34a; }
	.tag { font: 700 11px 'JetBrains Mono', monospace; padding: 4px 8px; color: #0a0a0a; }
	.tag.weak { background: #d4f34a; }
	.tag.res { background: #ff8a3d; }
</style>
