<!-- Calendar: Gantt of banners and events with a "now" line, latest announcements, reruns, iCal link. -->
<script lang="ts">
	import { rootUrl } from '#lib/hosts.ts';
	import { Gantt } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const rows = $derived(data.items.filter((i) => i.end >= data.from && (i.start ?? i.end) <= data.to).map((i) => ({ id: i.id, label: i.title, start: i.start, end: i.end, kind: i.kind, manual: i.manual, art: i.art })));
	const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
</script>

<h1 class="display">Calendar</h1>
<section class="card pad">
	<div class="legend small"><span class="key" style="background:var(--accent)"></span>Agent banners <span class="key" style="background:var(--rank-a)"></span>W-Engine banners <span class="key" style="background:var(--rank-b)"></span>Events <span class="key" style="background:var(--bad)"></span>Now</div>
	{#if rows.length}<Gantt {rows} from={data.from} to={data.to} />{:else}<p class="muted">No banners or events in this window yet.</p>{/if}
</section>

<div class="grid">
	<section class="card pad">
		<h2 class="display h2">Announcements</h2>
		{#each data.announcements as a (a.postId)}<p class="small"><span class="tag" style="color:var(--link)">{a.kind}</span> <a class="link" href={a.provenance.url} rel="noreferrer">{a.subject}</a> <span class="muted">{fmt(a.postedAt)}</span></p>{:else}<p class="muted">None yet.</p>{/each}
	</section>
	<section class="card pad">
		<h2 class="display h2">Longest since their last banner</h2>
		{#each data.reruns.slice(0, 10) as r (r.id)}<p class="small"><a class="link" href="{data.base}/agent/{r.id}">{r.name}</a> <span class="muted">last banner ended {fmt(r.lastEnd)}</span></p>{:else}<p class="muted">Banner history builds up as versions pass.</p>{/each}
		<h2 class="display h2">Subscribe</h2>
		{#if data.ical}<input class="input" readonly value={data.ical} aria-label="iCal URL" onfocus={(e) => (e.currentTarget as HTMLInputElement).select()} /><p class="small muted">Add this URL to Google or Apple Calendar.</p>
		{:else}<p class="small muted">Create your calendar link in <a class="link" href={rootUrl('/settings')}>Settings</a>.</p>{/if}
	</section>
</div>

<style>
	h1 { font-size: 2.6rem; margin: 0 0 12px; }
	.pad { padding: 16px; display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); gap: 12px; }
	.grid .pad { margin-bottom: 0; }
	.h2 { font-size: 1.3rem; margin: 8px 0 4px; }
	.legend { display: flex; gap: 8px; align-items: center; margin-bottom: 8px; }
	.key { width: 14px; height: 8px; border-radius: 2px; display: inline-block; }
	.muted { color: var(--muted); }
	.small { font-size: 0.82rem; margin: 0; }
</style>
