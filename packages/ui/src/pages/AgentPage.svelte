<!-- Agent page (6.11): header with your Mindscape, level, W-Engine and build score when owned, then tabs kept
     in the URL hash (#summary, #ascension, #skills, #mindscapes, #build). -->
<script lang="ts">
	import type { Action } from 'svelte/action';
	import Icon from '../components/Icon.svelte';
	import ProvenanceBadge from '../components/ProvenanceBadge.svelte';
	import ScoreBreakdown from '../components/ScoreBreakdown.svelte';
	import type { agentView } from '../data/views';

	type View = NonNullable<Awaited<ReturnType<typeof agentView>>>;
	let { v, base, enhance = () => {} }: { v: View; base: string; enhance?: Action<HTMLFormElement> } = $props();

	const TABS = [
		['summary', 'Summary'],
		['ascension', 'Ascension'],
		['skills', 'Skills'],
		['mindscapes', 'Mindscapes'],
		['build', 'Your build']
	] as const;
	let tab = $state('summary');
	// The tab follows the hash so links can open one directly.
	$effect(() => {
		const read = () => {
			const h = location.hash.slice(1);
			if (TABS.some(([id]) => id === h)) tab = h;
		};
		read();
		addEventListener('hashchange', read);
		return () => removeEventListener('hashchange', read);
	});

	const c = $derived(v.character);
	const kit = $derived(c.kit ?? {});
	const groups = $derived([...new Set((kit.skills ?? []).map((s) => s.group))]);
	const gear = $derived((v.owned?.gear ?? null) as { discs?: { slot: number; setName: string | null; main: { name: string; value: string }[]; subs: { name: string; value: string }[] }[]; skills?: { type: string | number; level: number }[] } | null);
	const weaponLink = (name: string) => (v.weaponIdByName[name] ? `${base}/database/weapons/${v.weaponIdByName[name]}` : null);
</script>

<header class="hero card">
	<Icon src={c.iconUrl ?? null} name={c.name} rarity={c.rarity} size={120} />
	<div class="who">
		<div class="tags">
			<span class="tag" style="color:{c.rarity === 'S' ? 'var(--rank-s)' : 'var(--rank-a)'}">{c.rarity}-rank</span>
			{#if v.tier}<span class="tag" style="color:var(--accent)">{v.tier}</span>{/if}
			{#if !c.released}<span class="tag" style="color:var(--warn)">Upcoming</span>{/if}
			<ProvenanceBadge confidence={c.provenance.confidence} source={c.provenance.source} />
		</div>
		<h1 class="display">{c.name}</h1>
		<p class="muted">
			{c.attributeVariant ? `${c.attributeVariant} (${c.attribute})` : c.attribute} · {c.role}{c.faction ? ` · ${c.faction}` : ''}{kit.version ? ` · since ${kit.version}` : ''}
		</p>
		{#if v.owned}
			<p class="mine">
				Yours: <b>M{v.owned.rank}</b> · Lv. {v.owned.level}{v.myWeapon ? ` · ${v.myWeapon.name} R${v.owned.weaponRank ?? 1}` : ''}
				{#if v.buildScore}· Build score <b>{v.buildScore.total}</b>{/if}
			</p>
		{:else}
			<form method="POST" action="{base}/roster?/wish" use:enhance class="row">
				<input type="hidden" name="id" value={c.id} />
				<button class="chip" name="field" value="wanted" aria-pressed={v.wish?.wanted ?? false}>★ Wanted</button>
				<button class="chip" name="field" value="planned" aria-pressed={v.wish?.planned ?? false}>Planned</button>
			</form>
		{/if}
	</div>
</header>

<nav class="tabs" aria-label="Agent sections">
	{#each TABS as [id, label] (id)}<a href="#{id}" class="chip" aria-current={tab === id ? 'page' : undefined}>{label}</a>{/each}
</nav>

{#if tab === 'summary'}
	<div class="cols">
		<section class="card pad">
			<h2 class="display h2">Recommended build</h2>
			{#if v.build}
				<p class="label">W-Engines</p>
				<ol>{#each v.build.weapons as w (w)}<li>{#if weaponLink(w)}<a class="link" href={weaponLink(w)}>{w}</a>{:else}{w}{/if}</li>{/each}{#if v.signature && !v.build.weapons.includes(v.signature.name)}<li><a class="link" href="{base}/database/weapons/{v.signature.id}">{v.signature.name}</a> <span class="muted">(signature)</span></li>{/if}</ol>
				{#if v.build.discSets.four}<p class="label">Drive Discs</p><p>4-piece <b>{v.build.discSets.four}</b>{#if v.build.discSets.two?.length} + 2-piece {v.build.discSets.two.join(' or ')}{/if}</p>{/if}
				{#if v.build.mainStats}<p class="label">Main stats</p><p>{#each Object.entries(v.build.mainStats) as [slot, stats] (slot)}<span class="chip">Disc {slot}: {stats.join(' / ')}</span> {/each}</p>{/if}
				{#if v.build.subPriority?.length}<p class="label">Sub-stat priority</p><p>{v.build.subPriority.join(' › ')}</p>{/if}
				<p class="src"><ProvenanceBadge confidence={v.build.provenance.confidence} source={v.build.provenance.source} /> <a class="link" href={v.build.provenance.url} rel="noreferrer">source</a></p>
			{:else}
				<p class="muted">No build data yet.</p>
			{/if}
		</section>
		<section class="card pad">
			<h2 class="display h2">Additional Ability</h2>
			<p class="prose-kit">{kit.additionalAbility ?? 'Not on the wiki yet.'}</p>
			<h2 class="display h2">Top teams</h2>
			{#each v.teams as t (t.ids.join())}
				<a class="team card-2" href="{base}/team?ids={t.ids.join(',')}">
					<span class="mono score">{t.total}</span>
					{#each t.ids as id (id)}<Icon src={v.icons[id] ?? null} name={v.names[id] ?? id} size={32} />{/each}
					<span>{t.ids.map((id) => v.names[id] ?? id).join(' · ')}</span>
					{#if t.projected}<span class="tag" style="color:var(--warn)">Projected</span>{/if}
				</a>
			{:else}
				<p class="muted">No teams yet{v.owned ? '' : ' (you do not own this agent; mark it Planned to see projected teams)'}.</p>
			{/each}
			{#if v.usedIn.length}
				<p class="label">Endgame usage</p>
				{#each v.usedIn as u (u.stage + u.members.join())}<p class="small">{u.members.map((id) => v.names[id] ?? id).join(' · ')} — {u.stage}, {u.appearance}%</p>{/each}
			{/if}
		</section>
	</div>
{:else if tab === 'ascension'}
	<section class="card pad">
		<h2 class="display h2">Max-level stats</h2>
		{#if kit.stats && Object.keys(kit.stats).length}
			<table class="stats"><tbody>{#each Object.entries(kit.stats) as [k, val] (k)}<tr><th scope="row">{k}</th><td class="mono">{val}</td></tr>{/each}</tbody></table>
		{:else}<p class="muted">Not on the wiki yet.</p>{/if}
		{#if v.build?.materials.length}
			<h2 class="display h2">Materials to full build</h2>
			<ul class="mats">{#each v.build.materials as m (m.name)}<li><span>{m.name}</span><span class="mono">×{m.count.toLocaleString('en-US')}</span></li>{/each}</ul>
		{/if}
	</section>
{:else if tab === 'skills'}
	<section class="card pad">
		{#each groups as g (g)}
			<h2 class="display h2">{g}</h2>
			{#each (kit.skills ?? []).filter((s) => s.group === g) as s (s.name)}<details><summary><b>{s.name}</b></summary><p class="prose-kit">{s.text}</p></details>{/each}
		{:else}<p class="muted">Skills are not on the wiki yet.</p>{/each}
	</section>
{:else if tab === 'mindscapes'}
	<section class="card pad">
		{#each kit.mindscapes ?? [] as m, i (m.name)}
			<div class="ms" class:have={(v.owned?.rank ?? 0) > i}><span class="tag">M{i + 1}</span><div><b>{m.name}</b><p class="prose-kit">{m.text}</p></div></div>
		{:else}<p class="muted">Mindscapes are not on the wiki yet.</p>{/each}
	</section>
{:else}
	<section class="card pad">
		{#if !v.owned}
			<p class="muted">You don't own {c.name}. Link your HoYoLAB account on the Accounts page to see your build here.</p>
		{:else}
			{#if v.buildScore}<h2 class="display h2">Build score {v.buildScore.total}/100</h2><ScoreBreakdown parts={v.buildScore.parts.map((p) => ({ label: `${p.label} (${p.pts}/${p.max})${p.hint ? ` — ${p.hint}` : ''}`, pts: p.pts, kind: p.pts < p.max ? 'base' : 'synergy' }))} />{/if}
			<h2 class="display h2">Discs</h2>
			<div class="discs">
				{#each gear?.discs ?? [] as d (d.slot)}
					<div class="card-2 disc"><span class="label">Disc {d.slot}</span><b>{d.setName ?? '—'}</b><span>{d.main.map((m) => `${m.name} ${m.value}`).join(', ')}</span><span class="small muted">{d.subs.map((s) => `${s.name} ${s.value}`).join(' · ')}</span></div>
				{:else}<p class="muted">No disc data from HoYoLAB yet.</p>{/each}
			</div>
		{/if}
	</section>
{/if}

<style>
	.hero { display: flex; gap: 20px; padding: 20px; align-items: center; margin-bottom: 12px; }
	h1 { font-size: 3rem; margin: 4px 0; }
	.tags { display: flex; gap: 6px; }
	.muted { color: var(--muted); }
	.mine { margin: 6px 0 0; }
	.row { display: flex; gap: 6px; margin-top: 6px; }
	.tabs { display: flex; gap: 6px; margin-bottom: 12px; flex-wrap: wrap; }
	.tabs .chip { text-decoration: none; }
	.cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 12px; }
	.pad { padding: 16px; }
	.h2 { font-size: 1.3rem; margin: 12px 0 8px; }
	.h2:first-child { margin-top: 0; }
	ol { margin: 4px 0 8px 18px; padding: 0; }
	.team { display: flex; align-items: center; gap: 6px; padding: 6px 8px; margin-bottom: 6px; text-decoration: none; color: inherit; font-size: 0.85rem; }
	.score { font-weight: 700; color: var(--accent); min-width: 28px; }
	.small { font-size: 0.8rem; margin: 2px 0; }
	.src { margin-top: 10px; display: flex; gap: 8px; align-items: center; font-size: 0.8rem; }
	.stats th { text-align: left; color: var(--muted); font-weight: 500; padding: 4px 16px 4px 0; }
	.mats { list-style: none; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 4px 16px; }
	.mats li { display: flex; justify-content: space-between; border-bottom: 1px solid var(--line); padding: 4px 0; }
	details { margin: 4px 0 8px; }
	.ms { display: flex; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--line); opacity: 0.7; }
	.ms.have { opacity: 1; }
	.ms .tag { color: var(--accent); height: fit-content; }
	.discs { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 8px; }
	.disc { display: flex; flex-direction: column; gap: 2px; padding: 8px; font-size: 0.85rem; }
</style>
