<!--
  Goals & Farming, as the mockup (ZZZ-Goals-Farming.dc.html): goal cards with how much is in hand, the
  combined shopping list (Have is editable: HoYoLAB has no bag API), then what to spend today's Battery on
  and when every goal is farmed. Counts read from screenshots (9B.8) wait for confirmation at the end.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { MetaLine, Tile } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const chars = $derived(Object.values(data.chars).sort((a, b) => a.name.localeCompare(b.name)));
	const fmt = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n.toLocaleString('en-US'));
	let adding = $state(false);
	/** Today's Battery spent on the biggest activities first, in whole runs, until it runs out. */
	const today = $derived.by(() => {
		let left = data.battery?.current ?? 0;
		const out: { activity: string; runs: number; battery: number }[] = [];
		for (const a of data.plan.activities) {
			if (left <= 0) break;
			const per = a.runs ? a.battery / a.runs : 0;
			const runs = per ? Math.min(a.runs, Math.floor(left / per)) : 0;
			if (runs > 0) {
				out.push({ activity: a.activity, runs, battery: runs * per });
				left -= runs * per;
			}
		}
		return { steps: out, left };
	});
	const ready = $derived(new Date(Date.now() + data.plan.days * 86_400_000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
	const firstGoal = $derived(data.goals[0] ? (data.chars[data.goals[0].characterId]?.name ?? '') : '');
</script>

<header>
	<MetaLine meta={data.meta} />
	<h1 class="zz-h1" style="margin-top: 4px">Goals &amp; Farming</h1>
	<p class="zz-lead" style="max-width: 800px">Set targets once; the app adds every goal into one shopping list and spends today's Battery on whatever finishes your nearest goal first.</p>
</header>

<div class="zz-cols" style="gap: 16px; align-items: flex-start">
	<section class="col" style="flex: 1 1 380px" aria-labelledby="goals-h">
		<h2 id="goals-h" class="zz-h2s">Goals</h2>
		{#each data.goals as g (g.id)}
			{@const c = data.chars[g.characterId]}
			<article class="zz-card goal">
				<div class="zz-row" style="gap: 12px; align-items: center">
					<Tile name={c?.name ?? g.characterId} src={c?.iconUrl ?? null} attribute={c?.attribute ?? null} size={40} />
					<a class="gn grow" href="{data.base}/agent/{g.characterId}">{c?.name ?? g.characterId} — Lv 60 · skills &amp; core</a>
					<form method="POST" action="?/remove" use:enhance><input type="hidden" name="id" value={g.id} /><button class="zz-btn sm" aria-label="Remove goal">✕</button></form>
				</div>
				{#if g.dueAt}<div class="zz-between zz-monol"><span>TARGET DATE</span><span>{new Date(g.dueAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span></div>{/if}
				<div class="zz-between zz-monol"><span>STATUS</span><span>{g.owned ? 'owned, building' : 'pre-farm, not pulled yet'}</span></div>
				<div class="zz-bar"><span style="width: {Math.round(g.inHand * 100)}%"></span></div>
				<span class="zz-monos">{Math.round(g.inHand * 100)}% OF MATERIALS IN HAND</span>
			</article>
		{/each}
		{#if adding || !data.goals.length}
			<form method="POST" action="?/add" use:enhance class="zz-row addform" onsubmit={() => (adding = false)}>
				<select class="zz-input grow" name="id" aria-label="Agent"><option value="">Pick an agent to build…</option>{#each chars as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select>
				<button class="zz-btn on">Add goal</button>
			</form>
		{:else}
			<button class="zz-btn add" type="button" onclick={() => (adding = true)}>+ Add goal</button>
		{/if}
	</section>

	<section class="col" style="flex: 1.6 1 560px" aria-labelledby="shop-h">
		<div class="zz-titlerow" style="gap: 12px"><h2 id="shop-h" class="zz-h2s">Shopping list</h2><span class="zz-monol">ALL GOALS COMBINED</span></div>
		<div class="tblwrap">
			<table class="tbl">
				<thead><tr><th>MATERIAL</th><th>NEED</th><th>HAVE</th><th>SHORT</th><th>WHERE</th><th>BATTERY</th></tr></thead>
				<tbody>
					{#each data.shopping as m (m.name)}
						<tr>
							<td><b>{m.name}</b></td>
							<td>{fmt(m.need)}</td>
							<td>
								<form method="POST" action="?/inventory" use:enhance>
									<input type="hidden" name="name" value={m.name} />
									<input class="have" name="count" type="number" min="0" value={m.have} aria-label="{m.name} you have" onchange={(e) => (e.currentTarget as HTMLInputElement).form?.requestSubmit()} />
								</form>
							</td>
							<td class={m.short ? 'zz-orange' : 'zz-good'}>{m.short ? fmt(m.short) : '✓'}</td>
							<td>{m.where ?? '—'}</td>
							<td>{m.battery ? `≈ ${m.battery}` : '—'}</td>
						</tr>
					{:else}
						<tr><td colspan="6" class="zz-sub">Add a goal to see the materials it needs.</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p class="zz-sub" style="margin: 0; font-size: 13px">“Have” counts are typed in once and kept up to date as you farm — HoYoLAB doesn't expose your bag. Everything else is synced.</p>
	</section>
</div>

<div class="zz-cols" style="gap: 16px; align-items: stretch">
	<section class="zz-light lime" style="flex: 2 1 560px" aria-labelledby="today-h">
		<span class="zz-monob" style="color: #141414; letter-spacing: 0.06em">TODAY{data.battery ? ` · ${data.battery.current} / ${data.battery.max} BATTERY (HOYOLAB)` : ' · LINK HOYOLAB FOR YOUR BATTERY'}</span>
		<h2 id="today-h" class="big">{data.plan.activities.length ? `Spend it on ${firstGoal ? `${firstGoal}'s build` : 'your goals'}` : 'Nothing to farm'}</h2>
		{#if today.steps.length}
			<ol>
				{#each today.steps as s (s.activity)}<li>{s.activity} ×{s.runs} runs — {s.battery} Battery</li>{/each}
				{#if today.left > 0}<li>Keep {today.left} for tomorrow's overflow</li>{/if}
			</ol>
		{:else if data.plan.activities.length}
			<ol>{#each data.plan.activities.slice(0, 3) as a (a.activity)}<li>{a.activity} — {a.runs} runs, {a.battery} Battery in all</li>{/each}</ol>
		{/if}
	</section>
	<section class="zz-card" style="flex: 1 1 360px" aria-labelledby="fc-h">
		<span class="zz-monos">FORECAST</span>
		<h2 id="fc-h" class="big" style="color: #f1f1ec">{data.plan.totalBattery ? `Ready ${ready}` : 'Nothing to farm'}</h2>
		<p class="zz-sub" style="margin: 0">{data.plan.days} days of Battery at 240 a day{data.plan.unplanned.length ? ` · not from Battery: ${data.plan.unplanned.map((u) => `${u.name} ×${fmt(u.need)}`).join(', ')}` : ''}</p>
	</section>
</div>

{#if data.proposals.length}
	<section class="zz-card" aria-labelledby="ocr-h">
		<div class="zz-row" style="gap: 8px">
			<h2 id="ocr-h" class="zz-h2s grow">Counts read from screenshots</h2>
			<span class="zz-tag" style="background: #8ec5ff; color: #0a0a0a">OCR</span>
			<form method="POST" action="?/proposals" use:enhance><input type="hidden" name="id" value="all" /><input type="hidden" name="decision" value="confirm" /><button class="zz-btn on">Confirm all</button></form>
			<form method="POST" action="?/proposals" use:enhance><input type="hidden" name="id" value="all" /><input type="hidden" name="decision" value="reject" /><button class="zz-btn">Reject all</button></form>
		</div>
		<p class="zz-sub">An experiment: the dailies VM photographed your inventory and these numbers were read from the pictures. Check them before confirming.</p>
		{#each data.proposals as p (p.id)}
			<div class="zz-line" style="gap: 8px; align-items: center">
				<span class="grow">{p.materialId}</span><span class="zz-monol">{p.current} → {p.count}</span>
				<form method="POST" action="?/proposals" use:enhance><input type="hidden" name="id" value={p.id} /><input type="hidden" name="decision" value="confirm" /><button class="zz-btn sm">Confirm</button></form>
				<form method="POST" action="?/proposals" use:enhance><input type="hidden" name="id" value={p.id} /><input type="hidden" name="decision" value="reject" /><button class="zz-btn sm">Reject</button></form>
			</div>
		{/each}
	</section>
{/if}

<style>
	.col { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
	.grow { flex: 1; min-width: 0; }
	.goal { display: flex; flex-direction: column; gap: 10px; }
	.gn { font: 700 16px Archivo, sans-serif; color: #f1f1ec !important; }
	.zz-btn.sm { min-height: 30px; padding: 0 10px; font-size: 11px; }
	.add { border-style: dashed; min-height: 44px; }
	.addform { gap: 8px; }
	.tblwrap { background: #141414; border: 1px solid #2c2c2c; overflow-x: auto; }
	.tbl { width: 100%; border-collapse: collapse; font-size: 13px; color: #f1f1ec; }
	.tbl th { text-align: left; font: 600 10px 'JetBrains Mono', monospace; color: #a3a39c; padding: 10px 12px; }
	.tbl td { padding: 9px 12px; border-top: 1px solid #2c2c2c; }
	.have { width: 80px; background: transparent; border: 1px solid transparent; color: #f1f1ec; font: inherit; padding: 2px 4px; }
	.have:hover, .have:focus { border-color: #3a3a3a; background: #0f0f0f; }
	.lime { background: #d4f34a; color: #141414; padding: 22px; display: flex; flex-direction: column; gap: 10px; }
	.big { margin: 0; font: 400 34px Anton, sans-serif; }
	ol { margin: 0; padding-left: 22px; display: flex; flex-direction: column; gap: 6px; font-size: 15px; }
</style>
