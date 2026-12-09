<!-- Team Builder (6.5): three slots plus a Bangboo buddy, scored live with the breakdown; every synergistic
     team from the engine (owned or projected pool) with a minimum-score slider, 10 per page, clashes hidden
     unless asked for; saved teams with an endgame assignment. -->
<script lang="ts">
	import type { TeamListEntry } from '@gp/core';
	import type { Snippet } from 'svelte';
	import type { Action } from 'svelte/action';
	import Icon from '../components/Icon.svelte';
	import ScoreBreakdown from '../components/ScoreBreakdown.svelte';
	import type { teamView } from '../data/views';

	type View = Awaited<ReturnType<typeof teamView>>;
	interface Saved { id: number; members: string[]; buddy: string | null; assignedTo: string | null; score: number | null }
	let {
		v,
		saved,
		bangboo,
		base,
		initial = [],
		enhance = () => {},
		teamExtra,
		after
	}: {
		v: View;
		saved: Saved[];
		bangboo: { id: string; name: string }[];
		base: string;
		initial?: string[];
		enhance?: Action<HTMLFormElement>;
		/** Optional extras the host app adds (Phase 9: the AI summary under the live score). */
		teamExtra?: Snippet<[TeamListEntry]>;
		/** Optional panels after the builder (Phase 9: rule review, "Ask your roster"). */
		after?: Snippet;
	} = $props();

	const byId = $derived(new Map(v.characters.map((c) => [c.id, c])));
	const name = (id: string) => byId.get(id)?.name ?? id;
	// svelte-ignore state_referenced_locally
	let slots = $state<(string | null)[]>([initial[0] ?? null, initial[1] ?? null, initial[2] ?? null]);
	let buddy = $state<string>('');
	let live = $state<TeamListEntry | null>(null);
	let minScore = $state(50);
	let showClashes = $state(false);
	let page = $state(0);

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

	const filtered = $derived(v.teams.filter((t) => t.total >= minScore && (showClashes || t.clashes.length === 0)));
	const pages = $derived(Math.max(1, Math.ceil(filtered.length / 10)));
	const shown = $derived(filtered.slice(page * 10, page * 10 + 10));
	$effect(() => {
		if (page >= pages) page = 0;
	});
	const pick = (t: TeamListEntry) => {
		slots = [...t.ids];
		scrollTo({ top: 0, behavior: 'smooth' });
	};
</script>

<header class="head">
	<h1 class="display">Team Builder</h1>
	<nav class="pool" aria-label="Pool">
		<a class="chip" aria-current={(v.pool === 'owned') ? 'true' : undefined} href="?pool=owned">Owned</a>
		<a class="chip" aria-current={(v.pool === 'projected') ? 'true' : undefined} href="?pool=projected">With planned agents</a>
	</nav>
</header>

<section class="builder card">
	<div class="slots">
		{#each slots as s, i (i)}
			<label class="slot card-2">
				<span class="label">{i === 0 ? 'Slot 1 · LEAD' : `Slot ${i + 1}`}</span>
				{#if s}<Icon src={byId.get(s)?.iconUrl ?? null} name={name(s)} rarity={byId.get(s)?.rarity ?? null} size={72} />{/if}
				<select class="input" bind:value={slots[i]} aria-label="Slot {i + 1}">
					<option value={null}>— choose —</option>
					{#each v.characters.filter((c) => c.owned || v.pool === 'projected') as c (c.id)}<option value={c.id}>{c.name}{c.owned ? '' : ' (not owned)'}</option>{/each}
				</select>
				{#if i === 0 && live?.lead}<span class="small">{live.lead.why}</span>{/if}
			</label>
		{/each}
		<label class="slot card-2">
			<span class="label">Buddy (Bangboo)</span>
			<select class="input" bind:value={buddy} aria-label="Buddy"><option value="">— none —</option>{#each bangboo as b (b.id)}<option value={b.id}>{b.name}</option>{/each}</select>
		</label>
	</div>
	<div class="result">
		{#if live}
			<div class="total"><span class="display big">{live.total}</span><span class="label">Team score</span></div>
			<ScoreBreakdown parts={live.parts} />
			{#if teamExtra}{@render teamExtra(live)}{/if}
			<div class="row">
				<button class="btn-ghost btn" type="button" onclick={autoOrder}>Auto-order</button>
				<form method="POST" action="?/save" use:enhance>
					<input type="hidden" name="members" value={slots.join(',')} />
					<input type="hidden" name="buddy" value={buddy} />
					<input type="hidden" name="score" value={live.total} />
					<button class="btn">Save team</button>
				</form>
			</div>
		{:else}
			<p class="muted">Pick three agents to score the team.</p>
		{/if}
	</div>
</section>

{#if after}{@render after()}{/if}

<section class="card list">
	<div class="list-head">
		<h2 class="display h2">All teams ({filtered.length})</h2>
		<label class="row">Min score <input type="range" min="50" max="100" bind:value={minScore} /> <span class="mono">{minScore}</span></label>
		<label class="row"><input type="checkbox" bind:checked={showClashes} /> Show clashes</label>
	</div>
	{#each shown as t (t.ids.join())}
		<button class="team card-2" type="button" onclick={() => pick(t)}>
			<span class="mono score">{t.total}</span>
			{#each t.ids as id, i (id)}<Icon src={byId.get(id)?.iconUrl ?? null} name={name(id)} rarity={byId.get(id)?.rarity ?? null} size={36} />{#if i === 0}<span class="tag lead">Lead</span>{/if}{/each}
			<span class="names">{t.ids.map(name).join(' · ')}</span>
			{#if t.projected}<span class="tag" style="color:var(--warn)">Projected</span>{/if}
			{#each t.clashes as cl (cl.why)}<span class="tag" style="color:var(--bad)" title={cl.why}>⚠ {name(cl.a)} clash</span>{/each}
		</button>
	{:else}
		<p class="muted">No teams at this score. Lower the minimum, or sync your roster on the Accounts page.</p>
	{/each}
	{#if pages > 1}
		<nav class="row pager" aria-label="Pages">
			<button class="btn-ghost btn" disabled={page === 0} onclick={() => page--}>Previous</button>
			<span class="mono">{page + 1} / {pages}</span>
			<button class="btn-ghost btn" disabled={page >= pages - 1} onclick={() => page++}>Next</button>
		</nav>
	{/if}
</section>

<section class="card list">
	<h2 class="display h2">Saved teams</h2>
	{#each saved as s (s.id)}
		<div class="team card-2">
			<span class="mono score">{s.score ?? '—'}</span>
			<span class="names">{s.members.map(name).join(' · ')}{s.buddy ? ` + ${bangboo.find((b) => b.id === s.buddy)?.name ?? ''}` : ''}</span>
			<form method="POST" action="?/assign" use:enhance class="row">
				<input type="hidden" name="id" value={s.id} />
				<select class="input" name="assignedTo" aria-label="Assign to" value={s.assignedTo ?? ''} onchange={(e) => (e.currentTarget as HTMLSelectElement).form?.requestSubmit()}>
					<option value="">Not assigned</option>
					<option value="shiyu:A">Shiyu side A</option>
					<option value="shiyu:B">Shiyu side B</option>
					<option value="assault:1">Deadly Assault boss 1</option>
					<option value="assault:2">Deadly Assault boss 2</option>
					<option value="assault:3">Deadly Assault boss 3</option>
				</select>
			</form>
			<form method="POST" action="?/delete" use:enhance><input type="hidden" name="id" value={s.id} /><button class="chip" aria-label="Delete saved team">✕</button></form>
		</div>
	{:else}<p class="muted">Save a team from the builder above.</p>{/each}
</section>

<style>
	.head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; flex-wrap: wrap; gap: 8px; }
	h1 { font-size: 2.6rem; margin: 0; }
	.pool { display: flex; gap: 6px; }
	.pool .chip { text-decoration: none; }
	.builder { display: grid; grid-template-columns: 2fr 1fr; gap: 16px; padding: 16px; margin-bottom: 12px; }
	@media (max-width: 900px) { .builder { grid-template-columns: 1fr; } }
	.slots { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
	@media (max-width: 720px) { .slots { grid-template-columns: repeat(2, 1fr); } }
	.slot { display: flex; flex-direction: column; gap: 6px; align-items: center; padding: 10px; }
	.slot select { width: 100%; }
	.result { display: flex; flex-direction: column; gap: 10px; }
	.total { display: flex; align-items: baseline; gap: 10px; }
	.big { font-size: 3.4rem; color: var(--accent); line-height: 1; }
	.row { display: flex; gap: 8px; align-items: center; }
	.list { padding: 16px; margin-bottom: 12px; display: flex; flex-direction: column; gap: 6px; }
	.list-head { display: flex; gap: 16px; align-items: center; flex-wrap: wrap; }
	.h2 { font-size: 1.3rem; margin: 0; }
	.team { display: flex; align-items: center; gap: 8px; padding: 6px 10px; text-align: left; color: inherit; font: inherit; cursor: pointer; flex-wrap: wrap; }
	.score { font-weight: 700; color: var(--accent); min-width: 30px; }
	.names { flex: 1; font-size: 0.85rem; }
	.lead { color: var(--accent); }
	.small { font-size: 0.75rem; color: var(--muted); text-align: center; }
	.muted { color: var(--muted); }
	.pager { justify-content: center; }
</style>
