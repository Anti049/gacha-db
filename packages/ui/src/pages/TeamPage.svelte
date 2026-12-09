<!--
  Team Builder, as the mockup (ZZZ-Team-Builder.dc.html). Left: three slot cards and the Bangboo slot, then
  "Your agents" (click to put an agent in the selected slot, click a placed agent to remove it) with the
  "Include wishlist" toggle. Right: the live team score with its grade, the reasons it went up or down,
  Save team / Auto-order / Assign to, the best fills for the selected slot, and your saved teams. Below:
  the host app's extra panels (Phase 9: Ask your roster, Rule review), then every possible team with a
  minimum-score slider and the anti-synergy toggle.
-->
<script lang="ts">
	import type { TeamListEntry } from '@gp/core';
	import type { Snippet } from 'svelte';
	import type { Action } from 'svelte/action';
	import MetaLine from '../components/MetaLine.svelte';
	import Tile from '../components/Tile.svelte';
	import { attributeColor, monogram } from '../data/colors';
	import type { teamView } from '../data/views';

	type View = Awaited<ReturnType<typeof teamView>>;
	interface Saved { id: number; members: string[]; buddy: string | null; assignedTo: string | null; score: number | null }
	let {
		v,
		saved,
		bangboo,
		base,
		initial = [],
		meta = null,
		enhance = () => {},
		teamExtra,
		after,
		guide,
	}: {
		v: View;
		saved: Saved[];
		bangboo: { id: string; name: string }[];
		base: string;
		initial?: string[];
		meta?: { version: string | null; syncedAt: string } | null;
		enhance?: Action<HTMLFormElement>;
		/** Optional extras the host app adds under the score (Phase 9: the AI summary). */
		teamExtra?: Snippet<[TeamListEntry]>;
		/** Optional panels between the builder and the team list (Phase 9: Ask your roster, Rule review). */
		after?: Snippet;
		/** Optional panels after the team list for the team in the builder (Phase 9C: the team guide). */
		guide?: Snippet<[TeamListEntry]>;
	} = $props();

	const ASSIGN = [['', 'Not assigned'], ['shiyu:A', 'Shiyu side A'], ['shiyu:B', 'Shiyu side B'], ['assault:1', 'Deadly Assault boss 1'], ['assault:2', 'Deadly Assault boss 2'], ['assault:3', 'Deadly Assault boss 3']] as const;
	const byId = $derived(new Map(v.characters.map((c) => [c.id, c])));
	const name = (id: string) => byId.get(id)?.name ?? id;
	const colorOf = (id: string) => attributeColor(byId.get(id)?.attributeVariant, byId.get(id)?.attribute);
	// svelte-ignore state_referenced_locally
	let slots = $state<(string | null)[]>([initial[0] ?? null, initial[1] ?? null, initial[2] ?? null]);
	// The first empty slot starts selected (slot 1 when the team is full); computed from `initial`, a prop.
	// svelte-ignore state_referenced_locally
	let target = $state(Math.max(0, [0, 1, 2].findIndex((i) => !initial[i])));
	let buddy = $state<string>('');
	let assignTo = $state('');
	let live = $state<TeamListEntry | null>(null);
	let minScore = $state(50);
	let showClashes = $state(false);
	let shownCount = $state(10);

	// Live score: ask the server's scorer whenever all three slots are filled.
	$effect(() => {
		const ids = slots.filter(Boolean) as string[];
		if (ids.length !== 3) {
			live = null;
			return;
		}
		const ctl = new AbortController();
		fetch(`${base}/team/score?ids=${ids.join(',')}`, { signal: ctl.signal })
			.then((r) => (r.ok ? r.json() : null))
			.then((s) => (live = s))
			.catch(() => {});
		return () => ctl.abort();
	});
	const autoOrder = () => {
		if (live) slots = [...live.ids];
	};
	/** Put an agent in the selected slot, or take it out when it is already in the team. */
	const place = (id: string) => {
		const at = slots.indexOf(id);
		if (at >= 0) {
			slots[at] = null;
			target = at;
			return;
		}
		slots[target] = id;
		const next = slots.findIndex((s) => !s);
		if (next >= 0) target = next;
	};
	const grade = (t: number) => (t >= 90 ? 'S' : t >= 80 ? 'A' : t >= 65 ? 'B' : 'C');

	// Agents to pick from: owned ones, plus wishlist (not owned) when the projected pool is on.
	const pickable = $derived(v.characters.filter((c) => c.released && (c.owned || v.pool === 'projected')));
	/** Best fills for the selected slot: teams with the other two members, ranked, with the change in score. */
	const fills = $derived.by(() => {
		const others = slots.filter((s, i) => s && i !== target) as string[];
		if (others.length !== 2) return [];
		const base0 = live?.total ?? 0;
		return v.teams
			.filter((t) => others.every((o) => t.ids.includes(o)))
			.map((t) => ({ id: t.ids.find((x) => !others.includes(x)) as string, team: t }))
			.filter((x) => x.id && x.id !== slots[target])
			.slice(0, 4)
			.map((x) => ({ ...x, delta: live ? x.team.total - base0 : x.team.total }));
	});

	const filtered = $derived(v.teams.filter((t) => t.total >= minScore && (showClashes || t.clashes.length === 0)));
	const load = (t: TeamListEntry) => {
		slots = [...t.ids];
		scrollTo({ top: 0, behavior: 'smooth' });
	};
	const assignLabel = (a: string | null) => ASSIGN.find(([k]) => k === (a ?? ''))?.[1] ?? '';
</script>

<header>
	<MetaLine {meta} />
	<h1 class="zz-h1" style="margin-top: 4px">Team Builder</h1>
	<p class="zz-lead" style="max-width: 800px">Build a squad from your roster — or include your wishlist to plan around pulls. The score explains itself: roles, active Additional Abilities and how often top players run the same team.</p>
</header>

<div class="zz-cols" style="gap: 18px; align-items: flex-start">
	<div class="col" style="flex: 3 1 560px">
		<div class="slots">
			{#each slots as s, i (i)}
				{@const c = s ? byId.get(s) : null}
				<div class="slot" class:sel={target === i} class:empty={!s} role="button" tabindex="0" aria-pressed={target === i} aria-label="Slot {i + 1}{c ? `: ${c.name}` : ''}" onclick={() => (target = i)} onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (target = i)}>
					{#if c}
						<div class="art" style="background: linear-gradient(160deg, #262626 30%, {colorOf(c.id)} 170%)">{#if c.iconUrl}<img src={c.iconUrl} alt="" />{:else}{monogram(c.name)}{/if}</div>
						<span class="zz-monos">SLOT {i + 1}{i === 0 ? ' · LEAD' : ''}</span>
						<span class="nm">{c.name}</span>
						<span class="zz-sub" style="font-size: 12px">{c.role} · {c.attributeVariant ?? c.attribute}</span>
						{#if live}<span class="zz-tag {live.aaActive.includes(c.id) ? 'solid' : 'out zz-orange'}" style="font-size: 10px">{live.aaActive.includes(c.id) ? 'ADDITIONAL ABILITY ON' : 'ADDITIONAL ABILITY OFF'}</span>{/if}
						<div class="zz-row" style="gap: 6px">
							{#if !c.owned}<span class="zz-tag" style="background: #8ec5ff; color: #0a0a0a; font-size: 10px">PROJECTED</span>{/if}
							<button class="zz-btn sm" type="button" onclick={(e) => { e.stopPropagation(); slots[i] = null; target = i; }}>Remove</button>
						</div>
						{#if i === 0 && live?.lead}<span class="zz-sub" style="font-size: 11px">{live.lead.why}</span>{/if}
					{:else}
						<span class="zz-monos">SLOT {i + 1}{i === 0 ? ' · LEAD' : ''}</span>
						<span class="zz-sub">{target === i ? 'Pick an agent below' : 'Empty'}</span>
					{/if}
				</div>
			{/each}
			<label class="slot empty buddy">
				<span class="zz-monos">BANGBOO</span>
				<select class="zz-input" bind:value={buddy} aria-label="Bangboo"><option value="">None</option>{#each bangboo as b (b.id)}<option value={b.id}>{b.name}</option>{/each}</select>
			</label>
		</div>

		<section aria-labelledby="agents-h" class="col" style="gap: 12px">
			<div class="zz-row" style="gap: 18px">
				<h2 id="agents-h" class="zz-h2s">Your agents</h2>
				<a class="check" href="?pool={v.pool === 'projected' ? 'owned' : 'projected'}" role="switch" aria-checked={v.pool === 'projected'}><span class="box" class:on={v.pool === 'projected'}>{v.pool === 'projected' ? '✓' : ''}</span>Include wishlist (projected roster)</a>
			</div>
			<span class="zz-monos">CLICK TO ADD TO THE SELECTED SLOT · CLICK AGAIN TO REMOVE</span>
			<div class="pick">
				{#each pickable as c (c.id)}
					{@const inTeam = slots.includes(c.id)}
					<button type="button" class="ag" class:in={inTeam} onclick={() => place(c.id)} aria-pressed={inTeam}>
						<span class="sq" style="background: linear-gradient(160deg, #262626 30%, {colorOf(c.id)} 170%)">{#if c.iconUrl}<img src={c.iconUrl} alt="" />{:else}{monogram(c.name)}{/if}</span>
						{#if !c.owned}<span class="b proj">PROJ</span>{/if}
						{#if inTeam}<span class="b team">IN TEAM</span>{/if}
						<span class="an">{c.name}</span>
						<span class="as">{c.role}</span>
					</button>
				{:else}<p class="zz-sub">No agents yet: link HoYoLAB on Accounts &amp; imports.</p>{/each}
			</div>
		</section>
	</div>

	<div class="col" style="flex: 2 1 380px">
		<section class="zz-card" aria-labelledby="score-h">
			<span id="score-h" class="zz-monos">TEAM SCORE</span>
			{#if live}
				<div class="zz-between" style="align-items: center"><span class="total">{live.total}</span><span class="grade">Grade {grade(live.total)}</span></div>
				{#if teamExtra}{@render teamExtra(live)}{/if}
				{#if live.clashes.length}<div class="clash">▲ {live.clashes.map((c) => c.why).join('; ')}</div>{/if}
				<div class="parts">
					{#each live.parts as p (p.label)}
						<div class="zz-between"><span><span style="color: {p.pts < 0 ? '#ff8a3d' : '#5ee0a6'}">{p.pts < 0 ? '▼' : '▲'}</span> {p.label}</span><span class="zz-monob">{p.pts > 0 ? '+' : p.pts < 0 ? '−' : ''}{Math.abs(p.pts)}</span></div>
					{/each}
				</div>
				<form method="POST" action="?/save" use:enhance class="col" style="gap: 12px">
					<input type="hidden" name="members" value={slots.join(',')} />
					<input type="hidden" name="buddy" value={buddy} />
					<input type="hidden" name="score" value={live.total} />
					<div class="zz-row" style="gap: 8px"><button class="zz-btn on big">Save team</button><button class="zz-btn big" type="button" onclick={autoOrder}>Auto-order</button></div>
					<label class="zz-row" style="gap: 10px"><span class="zz-monos">ASSIGN TO</span><select class="zz-input" name="assignedTo" bind:value={assignTo}>{#each ASSIGN as [k, l] (k)}<option value={k}>{l}</option>{/each}</select></label>
				</form>
			{:else}
				<p class="zz-sub" style="margin: 8px 0 0">Fill all three slots to score the team.</p>
			{/if}
		</section>

		{#if fills.length}
			<section class="zz-card" aria-labelledby="fill-h">
				<h2 id="fill-h" class="zz-h2s">Best fill for slot {target + 1}</h2>
				{#each fills as f (f.id)}
					<button type="button" class="fill" onclick={() => (slots[target] = f.id)}>
						<Tile name={name(f.id)} src={byId.get(f.id)?.iconUrl ?? null} attribute={byId.get(f.id)?.attribute ?? null} size={40} />
						<span class="grow"><b>{name(f.id)}</b><span class="zz-sub" style="display: block; font-size: 12px">{byId.get(f.id)?.role} · {byId.get(f.id)?.attribute}</span>{#if f.team.clashes.length}<span class="zz-orange" style="font-size: 12px">▲ {f.team.clashes[0]?.why}</span>{/if}</span>
						{#if !byId.get(f.id)?.owned}<span class="zz-tag" style="background: #8ec5ff; color: #0a0a0a; font-size: 10px">PROJ</span>{/if}
						<span class="delta" style="color: {f.delta >= 0 ? '#d4f34a' : '#ff8a3d'}">{live ? (f.delta >= 0 ? '+' : '−') + Math.abs(f.delta) : f.team.total}</span>
					</button>
				{/each}
			</section>
		{/if}

		<section class="zz-card" aria-labelledby="saved-h">
			<h2 id="saved-h" class="zz-h2s">Saved teams</h2>
			{#each saved as s (s.id)}
				<div class="savedrow">
					<span class="grow">{s.members.map(name).join(' · ')}{s.buddy ? ` + ${bangboo.find((b) => b.id === s.buddy)?.name ?? ''}` : ''}<span class="zz-monos" style="display: block">{s.score ?? '—'} PTS{s.assignedTo ? ` · ${assignLabel(s.assignedTo).toUpperCase()}` : ''}</span></span>
					<form method="POST" action="?/assign" use:enhance>
						<input type="hidden" name="id" value={s.id} />
						<select class="zz-input" name="assignedTo" aria-label="Assign to" value={s.assignedTo ?? ''} onchange={(e) => (e.currentTarget as HTMLSelectElement).form?.requestSubmit()}>{#each ASSIGN as [k, l] (k)}<option value={k}>{l}</option>{/each}</select>
					</form>
					<form method="POST" action="?/delete" use:enhance><input type="hidden" name="id" value={s.id} /><button class="zz-btn sm" aria-label="Delete saved team">✕</button></form>
				</div>
			{:else}<p class="zz-sub" style="margin: 10px 0 0">Save a team from the builder.</p>{/each}
		</section>
	</div>
</div>

{#if after}<div class="after">{@render after()}</div>{/if}

<section class="zz-card" aria-labelledby="all-h">
	<div class="zz-row" style="gap: 18px; flex-wrap: wrap">
		<h2 id="all-h" class="zz-h2s">All possible teams</h2>
		<span class="zz-monob zz-lime">{filtered.length} {filtered.length === 1 ? 'team' : 'teams'} at {minScore}+</span>
		<label class="zz-row" style="gap: 10px"><span class="zz-monos">MINIMUM SCORE {minScore}</span><input class="range" type="range" min="50" max="100" bind:value={minScore} /></label>
		<label class="zz-row" style="gap: 8px; font-size: 14px"><input type="checkbox" bind:checked={showClashes} /> Show teams with anti-synergies</label>
	</div>
	<p class="zz-monos" style="margin: 14px 0 0; padding-bottom: 14px; border-bottom: 1px solid #2c2c2c">ONLY TEAMS WITH A DAMAGE DEALER AND ≥2 ADDITIONAL ABILITIES ON, OR PROVEN META USAGE · USES THE WISHLIST TOGGLE ABOVE</p>
	{#each filtered.slice(0, shownCount) as t, i (t.ids.join())}
		<div class="trow">
			<span class="rank">{i + 1}</span>
			<span class="tt">{t.total}</span>
			<div class="mems">{#each t.ids as id, j (id)}<span class="mem"><span class="zz-monos">{j === 0 ? 'LEAD' : `#${j + 1}`}</span><Tile name={name(id)} src={byId.get(id)?.iconUrl ?? null} attribute={byId.get(id)?.attribute ?? null} size={44} /><span>{name(id)}</span></span>{/each}</div>
			<div class="grow col" style="gap: 4px">
				<div class="zz-row" style="gap: 6px">
					<span class="zz-tag out zz-lime">{t.aaActive.length} OF 3 ADDITIONAL ABILITIES</span>
					{#each t.parts.filter((p) => p.kind === 'meta') as p (p.label)}<span class="zz-tag solid">META · {p.label.replace('Endgame usage ', '').toUpperCase()}</span>{/each}
					{#if t.projected}<span class="zz-tag" style="background: #8ec5ff; color: #0a0a0a">NEEDS A WISHLIST PULL</span>{/if}
				</div>
				{#each t.clashes as cl (cl.why)}<span class="zz-orange" style="font-size: 12px">▲ {cl.why}</span>{/each}
				{#if t.lead}<span class="zz-sub" style="font-size: 12px">Order: {t.lead.why}</span>{/if}
			</div>
			<button class="zz-btn" type="button" onclick={() => load(t)}>Load in builder</button>
		</div>
	{:else}
		<p class="zz-sub" style="margin: 14px 0 0">No teams at this score. Lower the minimum, or sync your roster on Accounts &amp; imports.</p>
	{/each}
	{#if filtered.length > shownCount}<button class="zz-btn more" type="button" onclick={() => (shownCount += 10)}>Show {Math.min(10, filtered.length - shownCount)} more</button>{/if}
</section>

{#if guide && live}{@render guide(live)}{/if}

<style>
	.col { display: flex; flex-direction: column; gap: 18px; min-width: 0; }
	.grow { flex: 1; min-width: 0; }
	.slots { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 14px; }
	/* A slot card: lime ring when selected, dashed when empty. */
	.slot { background: #141414; border: 1px solid #2c2c2c; padding: 12px; display: flex; flex-direction: column; gap: 6px; cursor: pointer; min-height: 220px; box-sizing: border-box; color: #f1f1ec; text-align: left; font: inherit; }
	.slot.empty { border: 1px dashed #444; background: transparent; }
	.slot.sel { border: 2px solid #d4f34a; }
	.slot.buddy { cursor: default; }
	.art { height: 120px; display: flex; align-items: center; justify-content: center; font: 400 54px Anton, sans-serif; overflow: hidden; }
	.art img { height: 100%; width: 100%; object-fit: cover; object-position: top; }
	.nm { font: 400 24px Anton, sans-serif; text-transform: uppercase; }
	.zz-btn.sm { min-height: 30px; padding: 0 10px; font-size: 11px; }
	.check { display: inline-flex; gap: 10px; align-items: center; color: #f1f1ec !important; font-size: 14px; text-decoration: none; }
	.box { width: 20px; height: 20px; border: 1px solid #555; display: inline-flex; align-items: center; justify-content: center; font: 700 13px Archivo, sans-serif; }
	.box.on { background: #8ec5ff; border-color: #8ec5ff; color: #0a0a0a; }
	.pick { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 10px; }
	.ag { position: relative; background: #1a1a1a; border: 1px solid #2c2c2c; padding: 0 0 8px; cursor: pointer; display: flex; flex-direction: column; text-align: left; color: #f1f1ec; font: inherit; }
	.ag.in { border-color: #d4f34a; }
	.sq { height: 86px; display: flex; align-items: center; justify-content: center; font: 400 34px Anton, sans-serif; overflow: hidden; margin-bottom: 6px; }
	.sq img { width: 100%; height: 100%; object-fit: cover; object-position: top; }
	.b { position: absolute; top: 6px; font: 700 9px 'JetBrains Mono', monospace; padding: 2px 4px; color: #0a0a0a; }
	.b.proj { left: 6px; background: #8ec5ff; }
	.b.team { right: 6px; background: #d4f34a; }
	.an { font: 400 14px Anton, sans-serif; text-transform: uppercase; padding: 0 8px; }
	.as { font: 500 10px 'JetBrains Mono', monospace; color: #a3a39c; padding: 0 8px; }
	.total { font: 400 72px/1 Anton, sans-serif; color: #d4f34a; }
	.grade { font: 400 32px Anton, sans-serif; text-transform: uppercase; }
	.clash { margin-top: 12px; border: 1px solid #ff8a3d; background: #2a1708; padding: 10px 12px; font-size: 14px; }
	.parts { display: flex; flex-direction: column; gap: 8px; margin: 14px 0; font-size: 13px; }
	.fill { display: flex; gap: 12px; align-items: center; width: 100%; padding: 12px 0; border: 0; border-top: 1px solid #2c2c2c; background: none; color: #f1f1ec; font: inherit; text-align: left; cursor: pointer; }
	.delta { font: 400 26px Anton, sans-serif; }
	.savedrow { display: flex; gap: 10px; align-items: center; padding: 12px 0; border-top: 1px solid #2c2c2c; font-size: 14px; }
	.after { display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 16px; align-items: start; }
	.range { accent-color: #d4f34a; width: 200px; }
	.trow { display: flex; gap: 18px; align-items: center; padding: 16px 0; border-top: 1px solid #2c2c2c; flex-wrap: wrap; }
	.rank { font: 400 22px Anton, sans-serif; color: #8a8a84; width: 28px; }
	.tt { font: 400 40px Anton, sans-serif; color: #d4f34a; width: 64px; }
	.mems { display: flex; gap: 10px; }
	.mem { display: flex; flex-direction: column; align-items: center; gap: 3px; width: 64px; font-size: 12px; text-align: center; }
	.more { margin-top: 14px; border-style: dashed; }
</style>
