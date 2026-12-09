<!--
  Calendar, as the mockup (ZZZ-Calendar.dc.html): one timeline of banners (in the agent's attribute colour,
  tagged WANTED / LIVE / RERUN), events (green, with their reward) and the version, with today's line and
  the endgame resets; then the rerun predictor beside the iCal feed, and the latest announcements.
-->
<script lang="ts">
	import { rootUrl } from '#lib/hosts.ts';
	import { attributeColor, MetaLine } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();

	const t0 = $derived(Date.parse(data.from));
	const span = $derived(Math.max(1, Date.parse(data.to) - t0));
	const x = (iso: string | number | null) => Math.min(100, Math.max(0, (((iso === null ? t0 : typeof iso === 'number' ? iso : Date.parse(iso)) - t0) / span) * 100));
	const now = Date.now();
	const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
	const month = (ms: number) => new Date(ms).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
	const rows = $derived(data.items.filter((i) => i.end >= data.from && (i.start ?? i.end) <= data.to));
	// Axis ticks on the 1st and 15th of each month in the window.
	const ticks = $derived.by(() => {
		const out: number[] = [];
		const d = new Date(t0);
		d.setUTCDate(1);
		d.setUTCHours(0, 0, 0, 0);
		while (d.getTime() <= t0 + span) {
			for (const day of [1, 15]) {
				const ms = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), day);
				if (ms >= t0 && ms <= t0 + span) out.push(ms);
			}
			d.setUTCMonth(d.getUTCMonth() + 1);
		}
		return out;
	});
	// Shiyu Defense / Deadly Assault resets: the current cycle's end, then every 14 days, within the window.
	const resets = $derived.by(() => {
		if (!data.shiyuEnd) return [];
		const out: number[] = [];
		const step = 14 * 86_400_000;
		let ms = Date.parse(data.shiyuEnd);
		while (ms > t0) ms -= step;
		for (ms += step; ms <= t0 + span; ms += step) out.push(ms);
		return out;
	});
	/** A bar's colour and the tag written inside it. */
	const look = (r: (typeof rows)[number]) => {
		if (r.kind === 'event') {
			const conf = r.reward?.confidence === 'ocr' ? ' (OCR)' : r.reward?.confidence === 'estimate' ? ' (EST)' : '';
			return { color: '#5EE0A6', tag: r.reward ? `${r.reward.amount} POLY${conf}` : '' };
		}
		const first = r.featured?.[0] ?? '';
		const wanted = (r.featured ?? []).some((id) => data.wanted.includes(id));
		const live = !!r.start && Date.parse(r.start) <= now && Date.parse(r.end) > now;
		const tags = [wanted ? '★ WANTED' : null, r.rerun ? 'RERUN' : live ? 'LIVE' : r.start ? null : 'AFTER THE UPDATE'].filter(Boolean);
		return { color: r.kind === 'weapon' ? '#9C8CF0' : attributeColor(null, data.attrs[first] ?? null), tag: tags.join(' · ') };
	};
	const label = (r: (typeof rows)[number]) =>
		r.kind === 'event' ? `“${r.title.replace(/^["“]|["”]$/g, '')}”` : r.title.replace(/ \(([^)]*)\)$/, ' — $1');
	let copied = $state(false);
	const copy = async () => {
		if (!data.ical) return;
		await navigator.clipboard.writeText(data.ical);
		copied = true;
	};
	const masked = $derived(data.ical ? data.ical.replace(/[^/]{6}\.ics/, '••••••.ics') : null);
</script>

<header>
	<MetaLine meta={data.meta} />
	<h1 class="zz-h1" style="margin-top: 4px">Calendar</h1>
	<p class="zz-lead">Banners, events and resets on one timeline, built from HoYoLAB notices. Subscribe once and it lands in your calendar app.</p>
</header>

<section class="zz-card tl" aria-label="Timeline">
	{#if rows.length}
		<div class="grid">
			<div></div>
			<div class="axis">{#each ticks as t (t)}<span style="left: {x(t)}%">{month(t).toUpperCase()} {String(new Date(t).getUTCDate()).padStart(2, '0')}</span>{/each}</div>
			{#each rows as r (r.id)}
				{@const l = look(r)}
				<div class="lbl" title={r.title}>{#if r.kind === 'event'}<a href="{data.base}/events/{r.id.replace(/^event:/, '')}">{label(r)}</a>{:else if r.url}<a href={r.url} rel="noreferrer" target="_blank">{label(r)}</a>{:else}{label(r)}{/if}{#if r.manual} <span class="zz-tag" style="background: #c9c9c2; color: #0a0a0a; font-size: 9px">MANUAL</span>{/if}</div>
				<div class="track">
					<span class="bar" style="left: {x(r.start)}%; width: {Math.max(0.8, x(r.end) - x(r.start))}%; background: {l.color}" title="{r.start ? fmt(r.start) : 'After the update'} – {fmt(r.end)}">{l.tag}</span>
				</div>
			{/each}
			<div></div>
			<div class="lines" aria-hidden="true">
				{#each resets as ms (ms)}<span class="reset" style="left: {x(ms)}%"></span>{/each}
				<span class="today" style="left: {x(now)}%"></span>
			</div>
		</div>
		<div class="legend zz-monos">
			<span><i style="background: #d4f34a; width: 3px"></i>TODAY {fmt(new Date(now).toISOString()).toUpperCase()}</span>
			{#if resets.length}<span><i style="background: #8ec5ff; width: 3px"></i>SHIYU / DEADLY ASSAULT RESETS</span>{/if}
			<span><i style="background: #5ee0a6"></i>EVENTS</span>
			<span><i style="background: #9c8cf0"></i>W-ENGINES</span>
		</div>
	{:else}
		<p class="zz-sub">No banners or events in this window yet.</p>
	{/if}
</section>

<div class="zz-cols" style="gap: 16px; align-items: flex-start">
	<section style="flex: 2 1 560px; min-width: 0" aria-labelledby="rerun-h">
		<div class="zz-titlerow" style="gap: 12px; margin-bottom: 14px"><h2 id="rerun-h" class="zz-h2s">Rerun predictor</h2><span class="zz-monol">FROM PAST CHANNEL NOTICES</span></div>
		<table class="tbl">
			<thead><tr><th>AGENT</th><th>ROLE</th><th>LAST CHANNEL ENDED</th><th>SINCE</th><th>LIKELY NEXT RERUN</th></tr></thead>
			<tbody>
				{#each data.reruns as r (r.id)}
					<tr>
						<td><a href="{data.base}/agent/{r.id}"><i class="sq" style="background: {attributeColor(null, r.attribute)}"></i>{r.name}</a></td>
						<td>{r.role}</td>
						<td>{fmt(r.lastEnd)}{r.runs > 1 ? ` · ${r.runs} runs` : ''}</td>
						<td>{Math.round((now - Date.parse(r.lastEnd)) / 86_400_000)} days</td>
						<td>{r.window ? `${new Date(r.window.from).toLocaleDateString('en-US', { month: 'short' })} – ${new Date(r.window.to).toLocaleDateString('en-US', { month: 'short' })}` : 'uncertain'}</td>
					</tr>
				{:else}
					<tr><td colspan="5" class="zz-sub">Banner history builds up as versions pass.</td></tr>
				{/each}
			</tbody>
		</table>
		<p class="zz-sub" style="font-size: 13px">Likely windows come from the gaps between each limited agent's past runs; they firm up as history accumulates.</p>
	</section>
	<section class="zz-card" style="flex: 1 1 360px" aria-labelledby="ical-h">
		<span class="zz-monos">CALENDAR FEED</span>
		<h2 id="ical-h" class="zz-h2s" style="margin: 8px 0 12px">Subscribe (iCal)</h2>
		{#if data.ical}
			<label class="zz-sub" for="ical" style="font-size: 14px">Feed address</label>
			<input id="ical" class="zz-input feed" readonly value={masked} onfocus={(e) => (e.currentTarget as HTMLInputElement).select()} />
			<button class="zz-btn on big wide" type="button" onclick={copy} style="margin-top: 12px">{copied ? 'Copied ✓' : 'Copy feed link'}</button>
			<p class="zz-sub" style="font-size: 13px; margin: 12px 0 0">Includes wanted banners, event deadlines, resets and code expiry.</p>
		{:else}
			<p class="zz-sub">Create your calendar link in <a class="zz-lime" href={rootUrl('/settings')}>Settings</a>.</p>
		{/if}
	</section>
</div>

{#if data.announcements.length}
	<section class="zz-card" aria-labelledby="ann-h">
		<h2 id="ann-h" class="zz-h2s">Announcements</h2>
		{#each data.announcements as a (a.postId)}
			<div class="zz-line" style="gap: 10px; align-items: baseline"><span class="zz-tag out zz-lime" style="font-size: 10px">{a.kind.toUpperCase()}</span><a class="grow" href={a.provenance.url} rel="noreferrer" style="color: #f1f1ec">{a.subject}</a><span class="zz-monos">{fmt(a.postedAt)}</span></div>
		{/each}
	</section>
{/if}

<style>
	.tl { padding: 20px; }
	/* Labels in a 300px column, the timeline in the rest; the lines overlay the whole timeline column. */
	.grid { position: relative; display: grid; grid-template-columns: 300px 1fr; row-gap: 12px; align-items: center; }
	.axis { position: relative; height: 18px; font: 600 11px 'JetBrains Mono', monospace; color: #a3a39c; }
	.axis span { position: absolute; transform: translateX(-10%); white-space: nowrap; }
	.lbl { font: 600 14px Archivo, sans-serif; color: #f1f1ec; padding-right: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.lbl a { color: inherit; }
	.track { position: relative; height: 28px; background: #1b1b1b; }
	.bar { position: absolute; top: 0; height: 100%; display: flex; align-items: center; padding: 0 8px; box-sizing: border-box; overflow: hidden; white-space: nowrap; font: 700 10px 'JetBrains Mono', monospace; color: #0a0a0a; }
	.lines { position: absolute; top: 18px; bottom: 0; left: 300px; right: 0; pointer-events: none; }
	.reset, .today { position: absolute; top: 0; bottom: 0; width: 2px; }
	.reset { background: #8ec5ff; }
	.today { background: #d4f34a; }
	.legend { display: flex; gap: 18px; margin-top: 16px; flex-wrap: wrap; }
	.legend i { display: inline-block; width: 9px; height: 12px; margin-right: 6px; vertical-align: middle; }
	.tbl { width: 100%; border-collapse: collapse; background: #141414; border: 1px solid #2c2c2c; font-size: 14px; color: #f1f1ec; }
	.tbl th { text-align: left; font: 600 10px 'JetBrains Mono', monospace; color: #a3a39c; padding: 12px; }
	.tbl td { padding: 10px 12px; border-top: 1px solid #2c2c2c; }
	.tbl a { color: #f1f1ec; font-weight: 700; }
	.sq { display: inline-block; width: 11px; height: 11px; margin-right: 8px; }
	.feed { width: 100%; margin-top: 6px; font-family: 'JetBrains Mono', monospace; }
	.grow { flex: 1; min-width: 0; }
</style>
