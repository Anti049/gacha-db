<!-- Banners and events as bars across a date range, with a "now" line. Rows carry their own colour and label. -->
<script lang="ts">
	interface Row { id: string; label: string; start: string | null; end: string; kind: string; href?: string; manual?: boolean; art?: string }
	let { rows, from, to }: { rows: Row[]; from: string; to: string } = $props();
	const t0 = $derived(Date.parse(from));
	const span = $derived(Math.max(1, Date.parse(to) - t0));
	const x = (iso: string | null) => Math.min(100, Math.max(0, (((iso ? Date.parse(iso) : t0) - t0) / span) * 100));
	const now = $derived(x(new Date().toISOString()));
	const color = (kind: string) => (kind === 'character' ? 'var(--accent)' : kind === 'weapon' ? 'var(--rank-a)' : 'var(--rank-b)');
	const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
	const ticks = $derived(Array.from({ length: 7 }, (_, i) => new Date(t0 + (span * i) / 6).toISOString()));
</script>

<div class="gantt">
	<div class="axis">{#each ticks as t (t)}<span style="left:{x(t)}%">{fmt(t)}</span>{/each}</div>
	{#each rows as r (r.id)}
		<div class="row">
			<div class="row-label" title={r.label}>{#if r.art}<img class="art" src={r.art} alt="" loading="lazy" />{/if}{#if r.href}<a class="link" href={r.href}>{r.label}</a>{:else}{r.label}{/if}{#if r.manual} <span class="manual" title="Entered by an admin">Manual</span>{/if}</div>
			<div class="track">
				<span class="bar-span" style="left:{x(r.start)}%;width:{Math.max(0.8, x(r.end) - x(r.start))}%;background:{color(r.kind)}" title="{r.start ? fmt(r.start) : 'After the update'} – {fmt(r.end)}"></span>
			</div>
		</div>
	{/each}
	<div class="now" style="left:calc(200px + (100% - 200px) * {now / 100})" aria-hidden="true"></div>
</div>

<style>
	.gantt { position: relative; display: flex; flex-direction: column; gap: 6px; }
	.axis { position: relative; height: 18px; margin-left: 200px; font-size: 0.7rem; color: var(--muted); }
	.axis span { position: absolute; transform: translateX(-50%); white-space: nowrap; }
	.row { display: grid; grid-template-columns: 200px 1fr; align-items: center; gap: 0; }
	/* Banner art and the Manual tag (Phase 8: admin-entered data). */
	.art { width: 28px; height: 16px; object-fit: cover; border-radius: 3px; vertical-align: middle; margin-right: 6px; }
	.manual { font-size: 0.65rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--accent); }
	.row-label { font-size: 0.8rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-right: 8px; }
	.track { position: relative; height: 16px; background: #0f0f0f; border-radius: 4px; }
	.bar-span { position: absolute; top: 2px; bottom: 2px; border-radius: 3px; }
	.now { position: absolute; top: 18px; bottom: 0; width: 2px; background: var(--bad); }
</style>
