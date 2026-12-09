<!-- Hub: every game (with its own look), today's check-ins and recent alerts. -->
<script lang="ts">
	import { GAMES, gameUrl, rootUrl } from '#lib/hosts.ts';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	$effect(() => {
		document.documentElement.dataset.game = '';
	});
	const describe = (e: { type: string; payload: unknown }) => {
		const p = e.payload as Record<string, unknown>;
		return `${e.type.replace('.', ' ')}${p.name ? `: ${p.name}` : p.channelName ? `: ${p.channelName}` : p.code ? `: ${p.code}` : p.subject ? `: ${p.subject}` : ''}`;
	};
</script>

<svelte:head><title>Gacha Planner</title></svelte:head>

<main id="main" class="wrap">
	<header class="row between"><h1 class="display">Gacha Planner</h1><nav class="row"><a class="link" href={rootUrl('/accounts')}>Accounts</a><a class="link" href={rootUrl('/settings')}>Settings</a></nav></header>
	<div class="games">
		{#each GAMES as g (g.id)}
			<a class="game card" data-game={g.id} href={gameUrl(g.id)} style="background:var(--surface);border-color:var(--line);color:var(--ink)">
				<span class="emblem display" style="background:var(--accent);color:var(--accent-ink)">{g.short}</span>
				<b>{g.name}</b>
				<span class="small" style="color:var(--muted)">{g.enabled ? `${data.counts[g.id] ?? 0} characters on your roster` : 'Coming soon'}</span>
			</a>
		{/each}
	</div>
	<div class="grid">
		<section class="card pad">
			<h2 class="display h2">Check-in today</h2>
			{#each data.checkins as c (c.game)}<p class="small">{c.game.toUpperCase()}: {c.result === 'claimed' || c.result === 'already_claimed' ? '✓' : '✕'} {c.result.replace(/_/g, ' ')}{c.reward ? ` · ${c.reward}` : ''}</p>{:else}<p class="muted small">Not run yet today, or no linked accounts.</p>{/each}
		</section>
		<section class="card pad">
			<h2 class="display h2">Recent alerts</h2>
			{#each data.alerts as a (a.id)}<p class="small"><span class="mono muted">{a.createdAt.slice(5, 16).replace('T', ' ')}</span> {describe(a)}</p>{:else}<p class="muted small">Nothing yet.</p>{/each}
		</section>
	</div>
</main>

<style>
	.wrap { max-width: 1100px; margin: 0 auto; padding: 24px 20px 60px; display: flex; flex-direction: column; gap: 16px; }
	h1 { font-size: 3rem; margin: 0; }
	.row { display: flex; gap: 16px; align-items: center; }
	.between { justify-content: space-between; }
	.games { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
	.game { display: flex; flex-direction: column; gap: 8px; padding: 16px; text-decoration: none; border: 1px solid; }
	.game:hover { outline: 2px solid var(--accent); }
	.emblem { display: grid; place-items: center; width: 52px; height: 52px; border-radius: 10px; font-size: 1.1rem; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 12px; }
	.pad { padding: 16px; display: flex; flex-direction: column; gap: 4px; }
	.h2 { font-size: 1.3rem; margin: 0 0 4px; }
	.muted { color: var(--muted); }
	.small { font-size: 0.82rem; margin: 0; }
</style>
