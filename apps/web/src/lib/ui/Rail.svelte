<!-- The game rail: every page of the game, the game switcher and the shared pages. Collapses to a bottom bar
     under 720 px (the five most used pages, the rest behind "More"). -->
<script lang="ts">
	import { page } from '$app/state';
	import { GAMES, gameUrl, rootUrl } from '#lib/hosts.ts';
	import type { GameId } from '@gp/core';

	let {
		game,
		base,
		profiles,
		profileId,
		pendingRules = 0
	}: { game: GameId; base: string; profiles: { id: number; name: string }[]; profileId: number; pendingRules?: number } = $props();
	const LINKS = [
		['', 'Dashboard', '⌂'],
		['/today', 'Today', '☑'],
		['/roster', 'Agents', '☺'],
		['/team', 'Team Builder', '⚔'],
		['/endgame', 'Endgame', '◆'],
		['/pulls', 'Pulls & Resources', '★'],
		['/goals', 'Goals & Farming', '◎'],
		['/calendar', 'Calendar', '▦'],
		['/tiers', 'Free S-Rank & Tiers', '▲'],
		['/meta', 'Meta & Patch', '↗'],
		['/database', 'Database', '▤']
	] as const;
	const here = $derived(page.url.pathname.replace(new RegExp(`^/${game}`), '') || '');
	const active = (p: string) => (p === '' ? here === '' || here === '/' : here.startsWith(p));
	let more = $state(false);
</script>

<nav class="rail" aria-label="{game} pages">
	<a class="emblem display" href={rootUrl('/')} aria-label="All games">{GAMES.find((g) => g.id === game)?.short ?? game}</a>
	<ul>
		{#each LINKS as [p, label, icon], i (p)}
			<li class:extra={i >= 5} class:open={more}>
				<a href="{base}{p}" aria-current={active(p) ? 'page' : undefined}><span aria-hidden="true" class="ico">{icon}</span><span class="txt">{label}</span>{#if p === '/team' && pendingRules}<span class="badge" title="{pendingRules} rule proposals to review">{pendingRules}</span>{/if}</a>
			</li>
		{/each}
		<li class="more-btn"><button type="button" onclick={() => (more = !more)} aria-expanded={more}><span aria-hidden="true" class="ico">⋯</span><span class="txt">More</span></button></li>
	</ul>
	<div class="foot">
		<label class="label" for="game-switch">Game</label>
		<select id="game-switch" class="input" value={game} onchange={(e) => (location.href = gameUrl((e.currentTarget as HTMLSelectElement).value as GameId))}>
			{#each GAMES as g (g.id)}<option value={g.id}>{g.name}{g.enabled ? '' : ' (soon)'}</option>{/each}
		</select>
		<form method="POST" action={rootUrl('/settings?/switchProfile')}>
			<label class="label" for="profile-switch">Profile</label>
			<select id="profile-switch" name="id" class="input" value={profileId} onchange={(e) => (e.currentTarget as HTMLSelectElement).form?.requestSubmit()}>
				{#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
			</select>
		</form>
		<a class="link" href={rootUrl('/accounts')}>Accounts</a>
		<a class="link" href={rootUrl('/settings')}>Settings</a>
	</div>
</nav>

<style>
	.rail { position: sticky; top: 0; height: 100vh; width: 224px; flex: none; background: var(--rail); border-right: 1px solid var(--line); display: flex; flex-direction: column; padding: 14px 10px; gap: 12px; overflow-y: auto; }
	.emblem { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 10px; background: var(--accent); color: var(--accent-ink); text-decoration: none; font-size: 1.1rem; }
	ul { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 2px; }
	li a, li button { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 6px; color: var(--muted); text-decoration: none; font-size: 0.88rem; background: none; border: 0; width: 100%; cursor: pointer; font-family: inherit; }
	li a:hover, li button:hover { color: var(--ink); background: var(--surface); }
	li a[aria-current='page'] { background: var(--accent); color: var(--accent-ink); font-weight: 700; }
	.ico { width: 18px; text-align: center; }
	/* Rule proposals waiting for review (Phase 9.4). */
	.badge { margin-left: auto; min-width: 18px; padding: 0 5px; border-radius: 9px; background: var(--accent); color: var(--accent-ink); font-size: 0.7rem; font-weight: 700; text-align: center; }
	.more-btn { display: none; }
	.foot { margin-top: auto; display: flex; flex-direction: column; gap: 6px; font-size: 0.85rem; }
	@media (max-width: 720px) {
		.rail { position: fixed; bottom: 0; top: auto; left: 0; right: 0; height: auto; width: auto; flex-direction: row; padding: 4px; border-right: 0; border-top: 1px solid var(--line); z-index: 20; overflow: visible; }
		.emblem, .foot { display: none; }
		ul { flex-direction: row; width: 100%; justify-content: space-around; position: relative; }
		li a, li button { flex-direction: column; gap: 2px; font-size: 0.65rem; padding: 6px 4px; }
		li.extra { display: none; }
		li.extra.open { display: block; position: relative; }
		.more-btn { display: block; }
	}
</style>
