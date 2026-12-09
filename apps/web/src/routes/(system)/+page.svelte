<!--
  The hub, as in the mockup (Main.dc.html): greeting and "Sync all now", today's check-ins, a card per game
  in that game's own colours, alerts about wanted agents, alert channels and data sources.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { GAMES, gameUrl } from '#lib/hosts.ts';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	$effect(() => {
		document.documentElement.dataset.game = '';
	});
	const date = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
	const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
	const ago = (iso: string | null) => {
		if (!iso) return 'never';
		const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
		return m < 60 ? `${m}m ago` : m < 48 * 60 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
	};
	const gameName = (id: string) => GAMES.find((g) => g.id === id)?.name ?? id;
	/** Each game card's own colours and type (the mockup's per-game styles). */
	const CARD: Record<string, { bg: string; border: string; ink: string; sub: string; font: string; badge: string; unit: string; saved: string }> = {
		zzz: { bg: '#121212', border: '2px solid #D4F34A', ink: '#F2F2F2', sub: '#CFCFCF', font: "800 20px 'Space Grotesk', sans-serif; text-transform: uppercase; letter-spacing: 0.02em", badge: 'color: #121212; background: #D4F34A; padding: 3px 8px; border-radius: 4px; font-weight: 700', unit: 'agents', saved: 'pulls saved' },
		wuwa: { bg: '#0F1B22', border: '1px solid #2B4650', ink: '#E9F4F3', sub: '#A9C4C6', font: "500 20px 'Space Grotesk', sans-serif; letter-spacing: 0.04em", badge: 'color: #7FD6D0; border: 1px solid #7FD6D0; padding: 2px 8px; border-radius: 99px', unit: 'resonators', saved: 'pulls saved' },
		genshin: { bg: '#1C1813', border: '1px solid #5B4A2C', ink: '#F3EAD7', sub: '#CDBF9F', font: '600 20px Georgia, serif', badge: 'color: #E2C27A; border: 1px solid #E2C27A; padding: 2px 8px; border-radius: 99px', unit: 'characters', saved: 'wishes saved' },
		hsr: { bg: '#14122A', border: '1px solid #3D3577', ink: '#ECE9FF', sub: '#B7B0E0', font: "500 20px 'Space Grotesk', sans-serif; letter-spacing: 0.03em", badge: 'color: #C9BEFF; border: 1px solid #9C8CF0; padding: 2px 8px; border-radius: 99px', unit: 'characters', saved: 'warps saved' },
		endfield: { bg: '#EDEDEA', border: '1px solid #C9C9C2', ink: '#1B1C1E', sub: '#4A4C50', font: "700 20px 'Space Grotesk', sans-serif; text-transform: uppercase; letter-spacing: 0.06em", badge: 'color: #1B1C1E; background: #F2B33D; padding: 3px 8px; border-radius: 2px; font-weight: 700', unit: 'operators', saved: 'pulls saved' },
		silverpalace: { bg: '#17141A', border: '1px solid #4B3F4E', ink: '#EDE8EF', sub: '#B9AFBD', font: '600 20px Georgia, serif; font-style: italic', badge: 'color: #C7CCD6; border: 1px solid #C7CCD6; padding: 2px 8px; border-radius: 99px', unit: 'companions', saved: 'wanted' },
	};
	const TAG: Record<string, string> = { LIVE: '#D4F34A', SOON: '#8EC5FF', NEW: '#F5B971' };
	const strongInk = (id: string) => (id === 'endfield' ? '#1B1C1E' : '#FFFFFF');
</script>

<svelte:head><title>Gacha Planner</title></svelte:head>

<header class="sys-head">
	<div>
		<div class="sys-eyebrow">{today} · HoYoLAB {data.hoyolab ? 'connected' : 'not linked'} · <a href="/accounts">manage</a></div>
		<h1 class="sys-h1">Welcome back{data.user ? `, ${data.user.name}` : ''}</h1>
	</div>
	<form method="POST" action="/settings?/syncAll" use:enhance>
		<button class="sys-btn"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"></path><path d="M21 3v5h-5"></path></svg>Sync all now</button>
	</form>
</header>

<section aria-label="Daily check-in" class="checkin">
	<strong style="font-family: 'Space Grotesk', sans-serif">Daily check-in · after reset</strong>
	{#each data.checkins as c (c.game)}<span><span style="color: {c.ok ? '#7EE2A8' : '#FF8A8A'}">{c.ok ? '✓' : '✕'}</span> {gameName(c.game)}</span>{:else}<span class="sys-muted">Not run yet today{data.hoyolab ? '' : ' · link HoYoLAB on Accounts'}</span>{/each}
	<span style="color: #9AA1AF">{data.codesToday} code{data.codesToday === 1 ? '' : 's'} redeemed today · streak {data.streak} day{data.streak === 1 ? '' : 's'}</span>
</section>

<section aria-label="Games" class="games">
	{#each GAMES as g (g.id)}
		{@const c = CARD[g.id] ?? CARD.zzz}
		<a href={gameUrl(g.id)} class="game" style="background: {c?.bg}; border: {c?.border}; color: {c?.ink}">
			<div class="top"><span style="font: {c?.font}">{g.name}</span><span style="font-size: 12px; {c?.badge}">{g.id === 'zzz' ? (data.zzz.version ? `v${data.zzz.version}` : 'ZZZ') : 'Soon'}</span></div>
			{#if g.id === 'zzz'}
				<div style="font-size: 14px; color: {c?.sub}">{#if data.zzz.live}Live: <strong style="color: #FFFFFF">{data.zzz.live.who}</strong> · ends {date(data.zzz.live.end)}{:else}No banner live right now{/if}</div>
				<div class="nums" style="color: #A8A8A8"><span><strong style="color: #FFFFFF">{data.zzz.agents}</strong> agents</span><span><strong style="color: #FFFFFF">{data.zzz.pulls ?? '—'}</strong> pulls saved</span><span><strong style="color: #D4F34A">{data.zzz.wantedLive}</strong> wanted live</span></div>
			{:else}
				<div style="font-size: 14px; color: {c?.sub}">Sync source not configured yet</div>
				<div class="nums" style="color: {c?.sub}"><span><strong style="color: {strongInk(g.id)}">0</strong> {c?.unit}</span><span><strong style="color: {strongInk(g.id)}">0</strong> {c?.saved}</span></div>
			{/if}
		</a>
	{/each}
</section>

<div class="sys-cols">
	<section aria-labelledby="alerts" class="sys-card" style="flex: 2 1 460px; min-width: 0; gap: 14px">
		<h2 id="alerts" class="h2">Wanted alerts</h2>
		{#each data.alerts as a, i (a.id)}
			<div class="alert" style={i < data.alerts.length - 1 ? 'border-bottom: 1px solid #1F232C' : ''}>
				<span class="tagbox" style="background: {TAG[a.tag]}; margin-top: 2px">{a.tag}</span>
				<div style="flex: 1; min-width: 0"><div class="sys-strong">{a.title}</div><div class="sys-small" style="margin-top: 3px">{a.detail}</div></div>
				<span class="sys-tiny" style="color: #8A91A0">{date(a.at)}</span>
			</div>
		{:else}
			<p class="sys-note">Nothing about your wanted agents yet. Mark agents as wanted on their pages.</p>
		{/each}
	</section>
	<div style="flex: 1 1 300px; min-width: 0; display: flex; flex-direction: column; gap: 20px">
		<section aria-labelledby="notif" class="sys-card">
			<h2 id="notif" class="h2"><a href="/settings">Notifications →</a></h2>
			<div class="kv"><span>Discord webhook</span><span class={data.channels.discord ? 'sys-ok' : 'sys-muted'}>{data.channels.discord ? 'Connected' : 'Not set'}</span></div>
			<div class="kv"><span>Email (SMTP)</span><span class={data.channels.email ? 'sys-ok' : 'sys-muted'}>{data.channels.email ? 'Connected' : 'Not set'}</span></div>
			<div class="sys-small">Alerts: announced · 3 days before · live · 2 days before end</div>
		</section>
		<section aria-labelledby="syncs" class="sys-card" style="gap: 10px">
			<h2 id="syncs" class="h2"><a href="/settings">Data sources →</a></h2>
			{#each data.sources as s (s.label)}<div class="kv" style="font-size: 13px"><span>{s.label}</span><span class="sys-muted">{ago(s.lastOk)}</span></div>{/each}
		</section>
	</div>
</div>

<style>
	.checkin { display: flex; flex-wrap: wrap; gap: 10px 22px; align-items: center; background: #141821; border: 1px solid #1f232c; border-radius: 14px; padding: 14px 20px; font-size: 14px; }
	.games { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; }
	.game { display: flex; flex-direction: column; gap: 14px; padding: 20px; border-radius: 14px; }
	.top { display: flex; justify-content: space-between; align-items: center; }
	.nums { display: flex; gap: 20px; font-size: 13px; }
	.nums strong { font-size: 18px; }
	.h2 { margin: 0; font: 700 17px 'Space Grotesk', sans-serif; }
	.alert { display: flex; gap: 14px; align-items: flex-start; padding: 12px 0; }
	.kv { display: flex; justify-content: space-between; font-size: 14px; gap: 8px; }
</style>
