<!--
  Compare agents, as the mockup (ZZZ-Compare-agents.dc.html): the compared agents as lime chips (click one to
  drop it) and "+ Add agent", the side-by-side table, then the build card preview with Download PNG / Copy link
  and the disc optimizer, which only trades discs your agents already wear.
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { MetaLine } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const base = $derived(data.base);
	const href = (ids: string[], card?: string | null) => `${base}/compare?ids=${ids.join(',')}${card ? `&card=${card}` : ''}`;
	let copied = $state(false);
	const cardUrl = $derived(data.card ? `${base}/compare/card/${data.card.id}` : '');
	async function copyLink() {
		await navigator.clipboard.writeText(new URL(cardUrl, page.url.href).href);
		copied = true;
		setTimeout(() => (copied = false), 1500);
	}
	const ROWS: [string, (c: (typeof data.columns)[number]) => string][] = [
		['SPECIALTY · ATTRIBUTE', (c) => c.specialty],
		['TIER', (c) => c.tier ?? 'Not ranked'],
		['ENDGAME USAGE', (c) => (c.usage === null ? 'No usage stats' : c.usage === 0 ? 'Not in the top teams' : `${c.usage}%`)],
		['STATS AT LV 60', (c) => c.stats],
		['BEST TEAM WITH YOUR ROSTER', (c) => (c.best ? `${c.best.projected ? 'Not owned · projected' : c.best.names.join(' · ')} (${c.best.total})` : 'No team yet')],
	];
</script>

<header>
	<MetaLine meta={data.meta} />
	<h1 class="zz-h1" style="margin-top: 4px">Compare agents</h1>
	<p class="zz-lead" style="max-width: 820px">Two or three agents side by side, with the best team each makes from your roster. Any agent page can add itself here.</p>
</header>

<nav class="zz-row" style="gap: 6px; flex-wrap: wrap" aria-label="Compared agents">
	{#each data.columns as c (c.id)}
		<a class="zz-btn on" href={href(data.ids.filter((x) => x !== c.id), data.card?.id === c.id ? null : data.card?.id)} title="Remove {c.name}">{c.name}</a>
	{/each}
	<!-- Always offered, as in the mockup: with three agents the first one makes room. -->
	<label class="zz-btn add" title={data.ids.length >= 3 ? `Replaces ${data.columns[0]?.name ?? 'the first agent'}` : undefined}>
		+ Add agent
		<select aria-label="Add an agent" onchange={(e) => { const id = e.currentTarget.value; if (id) goto(href([...data.ids, id].slice(-3), data.card?.id)); }}>
			<option value="">Choose…</option>
			{#each data.choices as ch (ch.id)}<option value={ch.id}>{ch.name}</option>{/each}
		</select>
	</label>
</nav>

{#if data.columns.length}
	<section class="zz-card table" aria-label="Comparison">
		<div class="tr head">
			<span></span>
			{#each data.columns as c (c.id)}
				<a class="who" href={href(data.ids, c.id)} title="Show {c.name}'s build card"><span class="mono" style="background: {c.color}">{c.mono}</span><span class="nm">{c.name}</span></a>
			{/each}
		</div>
		{#each ROWS as [label, get] (label)}
			<div class="tr">
				<span class="lab">{label}</span>
				{#each data.columns as c (c.id)}<span>{get(c)}</span>{/each}
			</div>
		{/each}
	</section>

	<div class="zz-cols" style="gap: 16px; align-items: flex-start">
		{#if data.card}
			{@const k = data.card}
			<section class="zz-card" style="flex: 1.6 1 560px" aria-labelledby="card-h">
				<div class="zz-titlerow split"><h2 id="card-h" class="zz-h2s">Build card</h2><span class="zz-monol">IMAGE TO DOWNLOAD OR SHARE</span></div>
				<div class="bc" style="--c: {k.color}">
					<div class="pic" aria-hidden="true">{k.mono}</div>
					<div class="info">
						<span class="bn">{k.name}</span>
						<span class="zz-monob zz-lime" style="letter-spacing: 1px">{k.line}</span>
						{#if k.weapon}<span>{k.weapon}</span>{/if}
						{#if k.discs}<span class="soft">{k.discs}</span>{/if}
						{#if k.stats}<span class="soft">{k.stats}</span>{/if}
						{#if !k.owned}<span class="soft">Not in your roster: sync your account to fill the card.</span>{/if}
						<span class="foot">GACHA PLANNER{k.owner ? ` · ${k.owner.toUpperCase()}` : ''}</span>
					</div>
				</div>
				<div class="zz-row" style="gap: 8px; margin-top: 14px">
					<a class="zz-btn on" href="{cardUrl}?download=1" download>Download PNG</a>
					<button class="zz-btn" type="button" onclick={copyLink}>{copied ? 'Copied' : 'Copy link'}</button>
				</div>
			</section>
		{/if}
		<section class="zz-card" style="flex: 1 1 340px" aria-labelledby="opt-h">
			<div class="zz-titlerow split"><h2 id="opt-h" class="zz-h2s">Disc optimizer</h2><span class="zz-monol">EQUIPPED DISCS ONLY</span></div>
			{#each data.swaps as s (s.from + s.to + s.slot)}
				<p class="sw">Swap {s.fromName}'s Disc {s.slot} ({s.give.main[0]?.name ?? '?'}) with {s.toName}'s Disc {s.slot} ({s.take.main[0]?.name ?? '?'}): {s.fromName} {s.gain > 0 ? '+' : ''}{s.gain}, {s.toName} {s.cost > 0 ? '+' : ''}{s.cost}.</p>
			{:else}
				<p class="sw">No trade between your agents' equipped discs raises these builds.</p>
			{/each}
			<p class="zz-sub" style="font-size: 12px; margin: 8px 0 0">HoYoLAB reports only the discs your agents wear, so discs in storage are not included.</p>
		</section>
	</div>
{:else}
	<p class="zz-sub">Add two or three agents to compare them.</p>
{/if}

<style>
	.add { position: relative; }
	.add select { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
	.table { padding: 8px 20px; }
	.tr { display: grid; grid-template-columns: 280px repeat(3, minmax(0, 1fr)); gap: 16px; align-items: center; padding: 10px 0; border-bottom: 1px solid #2c2c2c; font-size: 15px; color: #f1f1ec; }
	.tr:last-child { border-bottom: 0; }
	.tr.head { padding: 14px 0; }
	.lab { font: 600 11px 'JetBrains Mono', monospace; color: #a3a39c; letter-spacing: 1px; }
	.who { display: flex; gap: 12px; align-items: center; text-decoration: none; }
	.mono { width: 40px; height: 40px; display: inline-flex; align-items: center; justify-content: center; font: 400 18px Anton, sans-serif; color: #0a0a0a; }
	.nm { font: 400 26px/1 Anton, sans-serif; color: #f1f1ec; text-transform: uppercase; }
	.bc { display: flex; gap: 24px; margin-top: 16px; padding: 18px; border: 2px solid #d4f34a; max-width: 560px; background: linear-gradient(135deg, #1b1b1b 35%, color-mix(in srgb, var(--c) 40%, transparent) 160%); }
	.pic { width: 150px; height: 270px; flex: none; display: flex; align-items: center; justify-content: center; font: 400 56px Anton, sans-serif; color: #f1f1ec; background: linear-gradient(180deg, #2a2a2a, var(--c) 140%); overflow: hidden; }
	.info { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: #f1f1ec; min-width: 0; }
	.bn { font: 400 34px/1 Anton, sans-serif; text-transform: uppercase; margin-bottom: 10px; }
	.soft { color: #c9c9c2; }
	.foot { margin-top: auto; font: 600 10px 'JetBrains Mono', monospace; color: #a3a39c; letter-spacing: 1px; }
	.sw { margin: 12px 0 0; font-size: 15px; line-height: 1.5; color: #f1f1ec; }
</style>
