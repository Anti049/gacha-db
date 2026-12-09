<!--
  Meta & Patch, as the mockup (ZZZ-Meta-Patch.dc.html): usage trends (the top teams over the last four
  usage snapshots), your own S/A/B tier list (drag a name to another row; it saves at once), what changed in
  this version, and upcoming agents with the beta opt-in. The AI patch impact sits on top when written.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import SafeMarkdown from '#lib/ui/ai/SafeMarkdown.svelte';
	import { MetaLine, Tile } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const name = (id: string) => data.chars[id]?.name ?? id;
	const ROWS = [
		['S', '#D4F34A', '#0A0A0A'],
		['A', '#F1F1EC', '#0A0A0A'],
		['B', '#3A3A3A', '#F1F1EC'],
		['?', '#222222', '#F1F1EC'],
	] as const;
	const TREND = { rising: '#D4F34A', steady: '#F1F1EC', falling: '#FF8A3D' } as Record<string, string>;
	// Local copy so a drop shows at once; it resets to the saved list whenever the page data changes.
	let list = $state<{ id: string; tier: string }[]>([]);
	$effect.pre(() => {
		list = data.myList.map((x) => ({ ...x }));
	});
	let dragging = $state<string | null>(null);
	let form: HTMLFormElement | undefined = $state();
	let moveId = $state('');
	let moveTier = $state('');
	/** Drop on a row: move the agent there and post it to ?/myTier. */
	const drop = (tier: string) => {
		if (!dragging) return;
		const item = list.find((x) => x.id === dragging);
		if (item) item.tier = tier;
		moveId = dragging;
		moveTier = tier;
		dragging = null;
		queueMicrotask(() => form?.requestSubmit());
	};
	/** "Export image": draws the tier list on a canvas and downloads it as a PNG. */
	function exportImage() {
		const w = 900;
		const rowH = 70;
		const c = document.createElement('canvas');
		c.width = w;
		c.height = ROWS.length * (rowH + 8) + 20;
		const g = c.getContext('2d');
		if (!g) return;
		g.fillStyle = '#141414';
		g.fillRect(0, 0, c.width, c.height);
		ROWS.forEach(([tier, bg, fg], i) => {
			const y = 10 + i * (rowH + 8);
			g.fillStyle = bg;
			g.fillRect(10, y, 60, rowH);
			g.fillStyle = fg;
			g.font = '32px Anton, sans-serif';
			g.fillText(tier, 30, y + 47);
			g.font = '15px Archivo, sans-serif';
			let x = 84;
			for (const item of list.filter((l) => l.tier === tier)) {
				const label = name(item.id);
				const tw = g.measureText(label).width + 20;
				if (x + tw > w - 10) break;
				g.strokeStyle = '#3A3A3A';
				g.strokeRect(x, y + 20, tw, 30);
				g.fillStyle = '#F1F1EC';
				g.fillText(label, x + 10, y + 41);
				x += tw + 8;
			}
		});
		const a = document.createElement('a');
		a.href = c.toDataURL('image/png');
		a.download = 'my-tier-list.png';
		a.click();
	}
</script>

<header>
	<MetaLine meta={data.meta} />
	<h1 class="zz-h1" style="margin-top: 4px">Meta &amp; Patch</h1>
	<p class="zz-lead">How the meta is moving, your own tier list, what changed this patch, and — if you opt in — beta kits for announced agents.</p>
</header>

{#if data.ai || data.patch}
	<section class="zz-card" aria-labelledby="patch-h">
		<div class="zz-row" style="gap: 10px">
			<h2 id="patch-h" class="zz-h2s">{data.patch ? `What ${data.patch.version} means for you` : 'Patch impact'}</h2>
			<span class="zz-tag" style="background: #8ec5ff; color: #0a0a0a">AI</span>
			<span style="flex: 1"></span>
			{#if data.isAdmin && data.ai}<form method="POST" action="?/patch" use:enhance><button class="zz-btn">{data.patch ? 'Write again' : 'Write it now'}</button></form>{/if}
		</div>
		{#if data.patch}
			<div class="md"><SafeMarkdown text={data.patch.markdown} /></div>
			<p class="zz-monos" style="margin: 0">WRITTEN BY {(data.patch.model ?? 'AI').toUpperCase()} · {new Date(data.patch.createdAt).toLocaleDateString()} · TOOLS: {data.patch.tools.join(', ').toUpperCase() || 'NONE'}</p>
		{:else}<p class="zz-sub">Written automatically when the next version is announced.</p>{/if}
	</section>
{/if}

<div class="zz-cols" style="gap: 16px; align-items: flex-start">
	<section class="zz-card" style="flex: 1 1 560px" aria-labelledby="trend-h">
		<div class="zz-titlerow" style="gap: 12px"><h2 id="trend-h" class="zz-h2s">Usage trends</h2><span class="zz-monol">LAST {data.snapCount} {data.snapCount === 1 ? 'SNAPSHOT' : 'SNAPSHOTS'} · BUILT FROM EACH SYNC</span></div>
		{#each data.trends as tr (tr.members.join())}
			{@const max = Math.max(...tr.series, 1)}
			<div class="trend">
				<div class="grow"><b>{tr.members.map(name).join(' · ')}</b><span class="zz-monos" style="display: block">{tr.now.toFixed(1)}% NOW · {tr.trend.toUpperCase()}</span></div>
				<div class="spark" aria-label="Share over the last snapshots: {tr.series.map((x) => `${x}%`).join(', ')}">
					{#each tr.series as v, i (i)}<span style="height: {Math.max(3, (v / max) * 44)}px; background: {TREND[tr.trend]}"></span>{/each}
				</div>
			</div>
		{:else}<p class="zz-sub">No usage data yet.</p>{/each}
	</section>

	<section style="flex: 1 1 560px; min-width: 0" aria-labelledby="mine-h">
		<div class="zz-titlerow" style="gap: 12px; margin-bottom: 14px"><h2 id="mine-h" class="zz-h2s">My tier list</h2><span class="zz-monol">DRAG TO RE-RANK · SEEDED FROM SYNCED TIERS</span></div>
		<form method="POST" action="?/myTier" use:enhance bind:this={form} hidden><input name="id" value={moveId} /><input name="tier" value={moveTier} /></form>
		{#each ROWS as [tier, bg, fg] (tier)}
			<div class="trow" role="list" aria-label="Tier {tier}" ondragover={(e) => e.preventDefault()} ondrop={(e) => { e.preventDefault(); drop(tier); }}>
				<span class="tl" style="background: {bg}; color: {fg}">{tier}</span>
				<div class="chips">
					{#each list.filter((l) => l.tier === tier) as item (item.id)}
						<span class="ch" role="listitem" draggable="true" ondragstart={() => (dragging = item.id)} ondragend={() => (dragging = null)}>{name(item.id)}</span>
					{/each}
				</div>
			</div>
		{/each}
		<div class="zz-row" style="gap: 8px; margin-top: 4px">
			<button class="zz-btn on big" type="button" onclick={exportImage}>Export image</button>
			<form method="POST" action="?/resetTiers" use:enhance><button class="zz-btn big">Reset to synced tiers</button></form>
		</div>
	</section>
</div>

<div class="zz-cols" style="gap: 16px; align-items: flex-start">
	<section class="zz-card" style="flex: 1 1 560px" aria-labelledby="chg-h">
		<div class="zz-titlerow" style="gap: 12px"><h2 id="chg-h" class="zz-h2s">What changed{data.version ? ` in ${data.version}` : ''}</h2><span class="zz-monol">DIFF OF SYNCED DATA</span></div>
		<div class="changes">
			{#each data.changed as c, i (i)}<span class="zz-monob zz-lime">+ {c.kind}</span><span>{c.text}</span>{/each}
			{#each data.moves as m (m.id)}<span class="zz-monob" style="color: #8ec5ff">~ TIER</span><span>{name(m.id)}: {m.from} → {m.to}</span>{/each}
		</div>
		{#if !data.changed.length && !data.moves.length}<p class="zz-sub">Nothing new in the synced data for this version yet.</p>{/if}
	</section>

	<section class="zz-card" style="flex: 1 1 560px" aria-labelledby="up-h">
		<div class="zz-titlerow" style="gap: 12px"><h2 id="up-h" class="zz-h2s">Upcoming agents</h2><span class="zz-monol">ANNOUNCED ON HOYOLAB</span></div>
		<form method="POST" action="?/beta" use:enhance style="margin: 14px 0">
			<button class="check" role="switch" aria-checked={data.beta}><span class="box" class:on={data.beta}>{data.beta ? '✓' : ''}</span>Show beta kit data (opt-in, may change before release)</button>
		</form>
		{#each data.upcoming as a (a.subject)}
			<div class="up">
				<Tile name={a.name} src={a.char?.iconUrl ?? null} attribute={a.char?.attribute ?? null} size={40} />
				<span class="grow"><b>{a.name}</b><span class="zz-sub" style="display: block; font-size: 13px">{a.char ? `${a.char.attribute} · ${a.char.role}${a.char.faction ? ` · ${a.char.faction}` : ''} · ` : ''}announced {new Date(a.postedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span></span>
			</div>
		{:else}<p class="zz-sub">No agents announced ahead of release right now.</p>{/each}
		{#if data.beta}
			<div class="beta"><span class="zz-monob zz-orange">BETA</span><p style="margin: 6px 0 0">Beta kits appear here once a beta build lists these agents, with a diff each time the beta changes.</p></div>
		{:else}<p class="zz-sub" style="font-size: 13px; margin: 12px 0 0">Beta data is off. Only official announcements are shown.</p>{/if}
	</section>
</div>

<style>
	.grow { flex: 1; min-width: 0; }
	.md { margin: 10px 0; color: #f1f1ec; line-height: 1.5; }
	.trend { display: flex; gap: 14px; align-items: center; padding: 14px 0; border-top: 1px solid #2c2c2c; color: #f1f1ec; }
	.spark { display: flex; gap: 6px; align-items: flex-end; height: 44px; }
	.spark span { width: 18px; display: block; }
	.trow { display: flex; background: #141414; border: 1px solid #2c2c2c; margin-bottom: 10px; min-height: 56px; }
	.tl { width: 56px; flex: none; display: flex; align-items: center; justify-content: center; font: 400 26px Anton, sans-serif; }
	.chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px; align-content: flex-start; }
	.ch { border: 1px solid #3a3a3a; padding: 8px 10px; font: 500 13px Archivo, sans-serif; color: #f1f1ec; cursor: grab; user-select: none; }
	.changes { display: grid; grid-template-columns: 90px 1fr; gap: 8px 12px; margin-top: 12px; font-size: 14px; color: #f1f1ec; }
	.check { display: inline-flex; gap: 10px; align-items: center; background: none; border: 0; padding: 0; color: #f1f1ec; font: 14px Archivo, sans-serif; cursor: pointer; }
	.box { width: 22px; height: 22px; border: 1px solid #555; display: inline-flex; align-items: center; justify-content: center; font: 700 14px Archivo, sans-serif; color: #0a0a0a; }
	.box.on { background: #d4f34a; border-color: #d4f34a; }
	.up { display: flex; gap: 12px; align-items: center; padding: 10px 0; border-top: 1px solid #2c2c2c; color: #f1f1ec; }
	.beta { margin-top: 12px; border: 1px dashed #f5b971; background: #1f1708; padding: 12px 14px; font-size: 14px; color: #f1f1ec; }
</style>
