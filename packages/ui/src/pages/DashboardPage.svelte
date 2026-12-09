<!--
  Dashboard, as the mockup (ZZZ-Dashboard.dc.html): "Now showing" banners (on air, next), agents announced
  without a banner, best squads for the current roster or with the wishlist, the endgame picks, pull
  priority and redemption codes.
-->
<script lang="ts">
	import Tile from '../components/Tile.svelte';
	import type { dashboardView } from '../data/views';
	type View = Awaited<ReturnType<typeof dashboardView>>;
	let { v, base }: { v: View; base: string } = $props();
	const day = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'with the update');
	const daysLeft = (iso: string) => Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000));
	const ago = (iso: string) => {
		const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
		return m < 60 ? `${m}m ago` : m < 48 * 60 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
	};
	const sub = (c: { variant: string | null; attribute: string | null; role: string | null; faction: string | null }) => [c.variant ?? c.attribute, c.role, c.faction].filter(Boolean).join(' · ');
	const TAG: Record<string, string> = { LIVE: 'background: #D4F34A; color: #0A0A0A', ANNOUNCED: 'background: #F5B971; color: #0A0A0A', RERUN: 'background: #C9C9C2; color: #0A0A0A' };
	const roles = (t: { members: { role: string | null }[] }) => t.members.map((m) => m.role ?? '').join(' · ');
</script>

<div class="zz-meta">ZENLESS ZONE ZERO{v.version ? ` · v${v.version}` : ''} · synced {ago(v.syncedAt)}</div>

<section aria-labelledby="onair" class="col14">
	<div class="zz-titlerow" style="gap: 14px">
		<h2 id="onair" style="margin: 0; font: 400 40px Anton, sans-serif; text-transform: uppercase; letter-spacing: 0.01em">Now showing</h2>
		<span class="zz-monol" style="color: #A3A39C">Signal Search · from HoYoLAB notices</span>
	</div>
	<div class="banners">
		{#each v.onAir as b (b.id)}
			{#each b.featured as f (f.id)}
				<article class="banner" style="border: 2px solid #D4F34A">
					<div class="top"><span class="zz-tag solid">● ON AIR</span>{#if f.wanted}<span class="zz-tag out zz-orange">★ WANTED</span>{/if}</div>
					<a class="who" href="{base}/agent/{f.id}"><Tile name={f.name} src={f.iconUrl} attribute={f.attribute} size={64} /><div><div class="nm">{f.name}</div><div class="zz-sub">{sub(f)}</div></div></a>
					<div class="zz-monol">{day(b.startAt)} → {day(b.endAt)} · <span style="color: #F1F1EC">{daysLeft(b.endAt)} days left</span></div>
				</article>
			{/each}
		{/each}
		{#each v.next as b (b.id)}
			{#each b.featured as f (f.id)}
				<article class="banner" style="border: 1px dashed #555">
					<div class="top"><span class="zz-tag" style="background: #8EC5FF; color: #0A0A0A">NEXT · {b.channelName.toUpperCase()}</span>{#if f.wanted}<span class="zz-tag out zz-orange">★ WANTED</span>{/if}</div>
					<a class="who" href="{base}/agent/{f.id}"><Tile name={f.name} src={f.iconUrl} attribute={f.attribute} size={64} /><div><div class="nm">{f.name}</div><div class="zz-sub">{sub(f)}{b.isRerun ? ' · rerun' : ''}</div></div></a>
					<div class="zz-monol">{day(b.startAt)} → {day(b.endAt)}</div>
				</article>
			{/each}
		{/each}
		{#if !v.onAir.length && !v.next.length}<p class="zz-dim">No agent banner in the data yet. Banner dates appear when the channel notice is posted.</p>{/if}
	</div>
	{#if v.announced.length}
		<div class="zz-row" style="gap: 10px; font-size: 13px; color: #C9C9C2">
			<span class="zz-monob" style="color: #F5B971">ANNOUNCED</span>
			{#each v.announced as a (a.subject)}<span style="border: 1px solid #333; padding: 6px 10px">{a.name}{a.card ? ` · ${a.card.attribute} · ${a.card.role}` : ''} — {day(a.postedAt)}</span>{/each}
			<span style="color: #A3A39C">Banner dates appear when the channel notice is posted.</span>
		</div>
	{/if}
</section>

<div class="zz-cols" style="gap: 24px">
	<section aria-labelledby="teams" class="col14" style="flex: 3 1 560px; min-width: 0">
		<div class="zz-between" style="align-items: center; gap: 12px">
			<h2 id="teams" class="zz-h2">Best squads</h2>
			<div role="group" aria-label="Roster mode" class="zz-seg">
				<a href="?pool=owned" aria-current={v.pool === 'owned' ? 'page' : undefined}>Current roster</a>
				<a href="?pool=projected" aria-current={v.pool === 'projected' ? 'page' : undefined}>+ Wishlist</a>
			</div>
		</div>
		{#if v.pool === 'projected' && v.projected}
			<a class="zz-article projected" href="{base}/team?ids={v.projected.ids.join(',')}">
				<div class="score zz-lime">{v.projected.total}</div>
				<div class="tiles">{#each v.projected.members as m (m.id)}<Tile name={m.name} src={m.iconUrl} attribute={m.attribute} />{/each}</div>
				<div class="info"><div style="font-weight: 700">{v.projected.members.map((m) => m.name).join(' · ')}</div><div class="zz-sub">{roles(v.projected)} · needs agents on your wishlist</div></div>
				<span class="zz-tag solid">PROJECTED {v.projected.gain >= 0 ? '+' : ''}{v.projected.gain}</span>
			</a>
		{/if}
		{#each v.teams as t (t.ids.join())}
			<a class="zz-article" href="{base}/team?ids={t.ids.join(',')}">
				<div class="score">{t.total}</div>
				<div class="tiles">{#each t.members as m (m.id)}<Tile name={m.name} src={m.iconUrl} attribute={m.attribute} />{/each}</div>
				<div class="info"><div style="font-weight: 700">{t.members.map((m) => m.name).join(' · ')}</div><div class="zz-sub">{roles(t)}{t.usage ? ` · ${t.usage.appearance.toFixed(2)}% of ${t.usage.mode === 'shiyu' ? 'Shiyu' : 'Deadly Assault'} ${t.usage.stage} clears` : ''}</div></div>
				{#if t.usage}<span class="zz-tag out zz-lime" style="font-weight: 700">META CORE</span>{/if}
			</a>
		{:else}
			<p class="zz-dim">No squads yet: link HoYoLAB or load your showcase on Accounts &amp; imports.</p>
		{/each}
		<div class="lights">
			<a class="zz-light" href="{base}/endgame"><span class="zz-monob" style="color: #141414; letter-spacing: 0.08em">SHIYU DEFENSE · 2 SQUADS</span><span class="lt">Score {v.endgame.shiyu?.total ?? '—'}</span><span style="font-size: 13px">{v.endgame.shiyu?.teams.map((t) => `${t[0]} squad`).join(' + ') || 'Needs two squads'}</span></a>
			<a class="zz-light" href="{base}/endgame"><span class="zz-monob" style="color: #141414; letter-spacing: 0.08em">DEADLY ASSAULT · 3 SQUADS</span><span class="lt">Score {v.endgame.assault?.total ?? '—'}</span><span style="font-size: 13px">{v.endgame.assault?.teams.length === 3 ? 'Three squads, no shared agents' : 'Needs three squads with no shared agents'}</span></a>
		</div>
	</section>

	<section aria-labelledby="prio" class="zz-card prio" style="flex: 2 1 380px; min-width: 0; padding: 20px">
		<h2 id="prio" class="zz-h2s">Pull priority</h2>
		{#each v.priority as p, i (p.id)}
			<a class="prow" href="{base}/agent/{p.id}">
				<span class="n">{i + 1}</span>
				<div style="flex: 1; min-width: 0">
					<div><strong style="font-size: 16px; color: #F1F1EC">{p.card.name}</strong> <span class="zz-tag" style="{TAG[p.tag] ?? 'background: #8EC5FF; color: #0A0A0A'}; font-size: 10px; padding: 2px 5px">{p.tag}</span></div>
					<div class="zz-sub">{p.gain > 0 ? `+${p.gain} to your endgame picks` : 'Small gain for your current picks'}{p.duplicate ? ' (Mindscape)' : ''}{p.expectedPulls ? ` · ~${p.expectedPulls} pulls expected${v.pity !== null ? ` from pity ${v.pity}` : ''}` : ''}{v.onHand !== null ? `, you have ${v.onHand}` : ''}</div>
				</div>
			</a>
		{:else}<p class="zz-dim">Nothing to rank yet: banners and your wishlist feed this list.</p>{/each}
		<a class="zz-btn on big wide" href="{base}/pulls" style="min-height: 44px; font-weight: 800">Plan pulls &amp; farming →</a>
	</section>
</div>

<section aria-labelledby="codes" class="zz-card" style="max-width: 340px; padding: 20px">
	<h2 id="codes" class="zz-h2s">Redemption codes</h2>
	<div class="zz-monos" style="letter-spacing: 0.08em">COLLECTED AUTOMATICALLY · AUTO-REDEEM {v.codes.some((c) => c.redeemed) ? 'ON' : 'WHEN LINKED'}</div>
	{#each v.codes as c (c.code)}
		<div class="zz-line" style="flex-direction: column; gap: 2px">
			<div class="zz-between" style="width: 100%"><span class="zz-monol" style="color: #F1F1EC; font-weight: 700; font-size: 14px">{c.code}</span><span class="zz-monob {c.redeemed ? 'zz-good' : 'zz-lime'}">{c.redeemed ? 'REDEEMED ✓' : 'NEW'}</span></div>
			<span class="zz-sub" style="font-size: 14px">{c.rewards}</span>
		</div>
	{:else}<p class="zz-dim">No active codes right now.</p>{/each}
</section>

<style>
	.col14 { display: flex; flex-direction: column; gap: 14px; }
	.banners { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }
	.banner { background: #141414; padding: 18px; display: flex; flex-direction: column; gap: 12px; }
	.top { display: flex; justify-content: space-between; align-items: center; }
	.who { display: flex; gap: 14px; align-items: center; color: #f1f1ec !important; }
	.nm { font: 400 28px Anton, sans-serif; text-transform: uppercase; }
	.score { font: 400 34px Anton, sans-serif; width: 64px; color: #f1f1ec; }
	.tiles { display: flex; gap: 6px; }
	.info { flex: 1; min-width: 220px; color: #f1f1ec; }
	.lights { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; }
	.lights a { color: #141414 !important; }
	.lt { font: 400 28px Anton, sans-serif; }
	.prio { gap: 4px; }
	.prow { display: flex; gap: 14px; align-items: flex-start; padding: 14px 0; border-bottom: 1px solid #2c2c2c; color: #f1f1ec !important; }
	.n { font: 400 30px Anton, sans-serif; color: #d4f34a; width: 24px; line-height: 1; padding-top: 4px; }
</style>
