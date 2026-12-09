<!--
  Game data, as the mockup (Admin-Data.dc.html): kind tabs; the records on the left (gap / synced / manual);
  the selected record's editor on the right, each field showing what the sources have and taking a fallback
  or an override; image upload for art and icons; bulk paste with a preview before anything saves.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import type { FieldSpec } from '@gp/core';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();

	const base = $derived(`/admin/data/${page.params.game}/${page.params.kind}`);
	const sel = $derived(data.selected);
	/** Per-field mode, starting from the entry that set it (or fallback). */
	let modes = $state<Record<string, 'fallback' | 'override'>>({});
	$effect(() => {
		modes = Object.fromEntries(data.fields.map((f) => [f.name, (sel?.manualFields[f.name]?.mode as 'fallback' | 'override') ?? 'fallback']));
	});
	/** The input text for a value of a field. */
	function shown(f: FieldSpec, v: unknown): string {
		if (v == null) return '';
		if (f.type === 'list' && Array.isArray(v)) return v.join(', ');
		if (f.type === 'json') return JSON.stringify(v, null, 2);
		if (f.type === 'boolean') return v ? 'yes' : 'no';
		if (f.type === 'number' && typeof v === 'object') return String((v as { amount?: number }).amount ?? '');
		if (f.type === 'datetime') return String(v).slice(0, 16);
		return String(v);
	}
	const SOURCE: Record<string, string> = { 'enka-store': 'Enka.Network', hoyowiki: 'HoYoWiki', 'hoyolab-news': 'HoYoLAB news', 'zzz-build': 'zzz-build', ocr: 'event art OCR', 'manual-fallback': 'your fallback', 'manual-override': 'your override' };
	const synced = (f: FieldSpec) => {
		const owner = sel?.owners[f.name];
		if (!owner || owner.startsWith('manual-')) return null;
		return { value: shown(f, sel?.values[f.name]), source: SOURCE[owner] ?? owner };
	};
	const optionsOf = (f: FieldSpec): readonly string[] => (f.type === 'boolean' ? ['yes', 'no'] : (f.options ?? []));
	const manualCount = $derived(Object.keys(sel?.manualFields ?? {}).length);
	const STATUS: Record<string, [string, string]> = { gap: ['Gap', 'warn'], manual: ['Manual', 'manual'], synced: ['Synced', 'ok'] };
	const uploaded = $derived(form && 'uploaded' in form ? form.uploaded : null);
	const art = $derived(data.fields.find((f) => f.name === 'artUrl' || f.name === 'iconUrl'));
	/** Art field value: a fresh upload wins, then what is stored. */
	const artValue = $derived(uploaded?.path ?? (art ? shown(art, sel?.values[art.name]) : ''));
	const bulk = $derived(form && 'bulk' in form ? form.bulk : null);
	const bulkValid = $derived(bulk ? bulk.rows.filter((r) => !r.errors.length).length : 0);
	let bulkText = $state('');
	const SAMPLE: Record<string, string> = {
		banners: 'id,channelName,kind,version,featuredIds,startAt,endAt',
		events: 'id,name,startAt,endAt,premiumCurrency',
		characters: 'id,name,rarity,role,attribute,released',
		weapons: 'id,name,rarity,role,signatureFor',
		bangboo: 'id,name,rarity',
		materials: 'id,name',
	};
</script>

<svelte:head><title>Game data · Admin</title></svelte:head>

<header>
	<div class="sys-eyebrow"><a class="u" href="/admin">Admin</a> · Zenless Zone Zero</div>
	<h1 class="sys-h1">Game data</h1>
</header>

<nav class="tabs" aria-label="Kind">
	{#each data.tabs as tb (tb.slug)}<a href="/admin/data/{page.params.game}/{tb.slug}" class="tab" aria-current={tb.slug === data.tab.slug ? 'page' : undefined}>{tb.label}</a>{/each}
</nav>

<div class="sys-cols">
	<section aria-labelledby="list" class="sys-card" style="flex: 1 1 300px; max-width: 360px; min-width: 0">
		<h2 id="list" class="sys-h2">{data.tab.label}{data.tab.kind === 'banners' && data.version ? ` · ZZZ ${data.version}` : ''}</h2>
		<form method="GET"><input class="sys-input" name="q" value={data.q} placeholder="Search {data.tab.label.toLowerCase()}" aria-label="Search" /></form>
		<div class="list">
			{#each data.rows as r (r.id)}
				<a class="item" href="{base}?id={encodeURIComponent(r.id)}" aria-current={sel?.id === r.id ? 'true' : undefined}>
					<div class="sys-h2-row" style="align-items: flex-start; flex-wrap: nowrap"><span class="sys-strong">{r.label}</span>{#if STATUS[r.status]}<span class="pill {STATUS[r.status]?.[1]}">{STATUS[r.status]?.[0]}</span>{/if}</div>
					<div class="sys-tiny" style="margin-top: 4px">{r.sub}</div>
				</a>
			{:else}<p class="sys-note">No {data.tab.label.toLowerCase()} yet.</p>{/each}
		</div>
		<a class="sys-btn wide" href="{base}?new=1">+ New {data.tab.label.replace(/s$/, '').toLowerCase()}</a>
	</section>

	<div class="sys-col-main" style="flex: 2 1 520px">
		{#if sel}
			<section aria-labelledby="ed" class="sys-card">
				<div class="sys-h2-row">
					<h2 id="ed" class="sys-h2">{sel.creating ? `New ${data.tab.label.replace(/s$/, '').toLowerCase()}` : String(sel.values.name ?? sel.values.channelName ?? sel.id)}</h2>
					{#if !sel.creating}<span class="sys-small">{manualCount} manual field{manualCount === 1 ? '' : 's'}</span>{/if}
				</div>
				{#if data.gap}<p class="sys-note" style="color: #F5B971">Opened from a data gap: {data.gap}.</p>{/if}
				{#if page.url.searchParams.get('saved') === '1'}<div class="okbox">Saved. The merge ran for {data.tab.label.toLowerCase()}; anything this changes shows with a MANUAL badge, and the audit log is updated.</div>{/if}
				{#if form && 'cleared' in form}<div class="okbox">Cleared. The sources' values are back.</div>{/if}
				<form method="POST" action="?/save" use:enhance class="fields">
					{#each data.fields as f (f.name)}
						{@const s = synced(f)}
						{@const m = sel.manualFields[f.name]}
						<div class="field">
							<div class="sys-h2-row">
								<label class="sys-strong" for="f-{f.name}">{f.label}{#if sel.creating && f.required}<span class="sys-bad"> *</span>{/if}</label>
								{#if f.name !== 'id'}
									<div class="modes" role="radiogroup" aria-label="{f.label}: how to use this value">
										{#each ['fallback', 'override'] as mo (mo)}<button type="button" role="radio" aria-checked={modes[f.name] === mo} class="mode" onclick={() => (modes[f.name] = mo as 'fallback' | 'override')}>{mo === 'fallback' ? 'Fallback' : 'Override'}</button>{/each}
										<input type="hidden" name="mode.{f.name}" value={modes[f.name]} />
									</div>
								{/if}
							</div>
							{#if !sel.creating}
								<div class="sys-small">{#if s}Synced: <strong style="color: #E6E8EE">{s.value || '—'}</strong> · {s.source}{:else}<span style="color: #F5B971">No synced value</span>{/if}{#if m} · <span style="color: #C49BFF">your {m.mode}: {shown(f, m.value)}</span> <button class="linkbtn" formaction="?/clear" formnovalidate name="entry" value={m.entryId}>clear</button>{/if}</div>
							{/if}
							<div class="sys-row" style="flex-wrap: nowrap">
								{#if f.type === 'select' || f.type === 'boolean'}
									<select id="f-{f.name}" class="sys-input value" class:override={modes[f.name] === 'override'} name={f.name} value={shown(f, m?.value ?? (sel.creating ? undefined : sel.values[f.name]))}>
										<option value="">—</option>
										{#each optionsOf(f) as o (o)}<option value={o}>{o === 'yes' ? 'Yes' : o === 'no' ? 'No' : o}</option>{/each}
									</select>
								{:else if f.type === 'longtext' || f.type === 'json'}
									<textarea id="f-{f.name}" class="sys-input value" class:override={modes[f.name] === 'override'} name={f.name} rows={f.type === 'json' ? 6 : 3}>{shown(f, m?.value ?? sel.values[f.name])}</textarea>
								{:else}
									<input id="f-{f.name}" class="sys-input value" class:override={modes[f.name] === 'override'} name={f.name} value={f === art ? artValue : shown(f, m?.value ?? sel.values[f.name])} type={f.type === 'datetime' ? 'datetime-local' : f.type === 'number' ? 'number' : 'text'} readonly={!sel.creating && f.name === 'id'} required={sel.creating && f.required} />
								{/if}
								<span class="sys-tiny hint">{f.help ?? ''}{f.type === 'datetime' ? ' (UTC)' : ''}{#if modes[f.name] === 'override'} <span class="sys-bad">Wins over the source until cleared</span>{/if}</span>
							</div>
						</div>
					{/each}
					<label class="sys-field">Note (shown on the MANUAL badge)<input class="sys-input" name="note" value={sel.note ?? ''} placeholder="Where this value came from" /></label>
					{#if form && 'errors' in form && form.errors?.length}<ul class="sys-bad sys-note" role="alert">{#each form.errors as e (e)}<li>{e}</li>{/each}</ul>{/if}
					<div class="sys-row"><button class="sys-btn primary">Save and merge</button><a class="sys-btn" href={base}>Cancel</a></div>
				</form>
				{#if art}
					<div class="field" style="border-top: 1px solid #1F232C; padding-top: 16px">
						<div class="sys-strong">{art.name === 'artUrl' ? 'Banner art' : 'Icon'}</div>
						<form method="POST" action="?/upload" enctype="multipart/form-data" use:enhance class="drop">
							<label class="dropzone">Drop an image or choose a file<span class="sys-tiny">PNG, JPEG or WebP · up to 5 MB · converted to WebP</span><input type="file" name="file" accept="image/png,image/jpeg,image/webp" onchange={(e) => (e.currentTarget as HTMLInputElement).form?.requestSubmit()} /></label>
						</form>
						{#if form && 'uploadError' in form}<p class="sys-bad sys-note">{form.uploadError}</p>{/if}
						{#if artValue}
							<div class="sys-row" style="align-items: flex-start">
								<img src={artValue} alt="" class="preview" />
								<div class="sys-small">{#if uploaded}<strong style="color: #E6E8EE">{uploaded.name}</strong> · {uploaded.width}×{uploaded.height} · {Math.round(uploaded.size / 1024)} KB<br />Stored as {uploaded.path.slice(0, 18)}… · metadata removed<br /><span style="color: #F5B971">Save the form to use it.</span>{:else}Stored as {artValue.slice(0, 24)}…{/if}</div>
							</div>
						{/if}
					</div>
				{/if}
			</section>
		{:else}
			<section class="sys-card"><p class="sys-note">Pick a record on the left, or add a new one.</p></section>
		{/if}

		<section aria-labelledby="bp" class="sys-card">
			<div class="sys-h2-row"><h2 id="bp" class="sys-h2">Bulk paste</h2><span class="pill">CSV / JSON</span></div>
			<p class="sys-note">For a whole version's {data.tab.label.toLowerCase()} on patch day. Checked against the same rules as the form; nothing saves until you confirm the preview.</p>
			<form method="POST" action="?/bulk" use:enhance class="fields">
				<textarea class="sys-input" name="text" rows="5" placeholder={SAMPLE[data.tab.slug] ?? ''} bind:value={bulkText}>{form && 'text' in form ? form.text : ''}</textarea>
				<label class="sys-row sys-small"><input type="radio" name="mode" value="fallback" checked style="accent-color: #8EC5FF" /> Fallback <input type="radio" name="mode" value="override" style="accent-color: #8EC5FF; margin-left: 10px" /> Override</label>
				{#if bulk}
					{#if bulk.parseError}<p class="sys-bad sys-note">{bulk.parseError}</p>{/if}
					{#if bulk.saved}<p class="sys-ok sys-note">Saved {bulk.saved} rows and merged them.</p>{/if}
					{#each bulk.rows as r (r.line)}
						<div class="sys-small" style={r.errors.length ? 'color: #FF8A8A' : 'color: #7EE2A8'}>{r.errors.length ? '✕' : '✓'} {r.entityId || `Row ${r.line}`} — {r.errors.length ? r.errors.join('; ') : r.action === 'add' ? 'new record' : 'updates an existing record'}</div>
					{/each}
				{/if}
				<div class="sys-row">
					<button class="sys-btn" name="confirm" value="0">Check</button>
					{#if bulk && !bulk.saved && bulkValid}<button class="sys-btn primary" name="confirm" value="1">Save {bulkValid} valid row{bulkValid === 1 ? '' : 's'}</button>{/if}
				</div>
			</form>
		</section>
	</div>
</div>

<style>
	.tabs { display: flex; gap: 8px; flex-wrap: wrap; }
	.tab { padding: 10px 14px; border-radius: 10px; border: 1px solid #2a2f3a; background: #161a22; font: 600 13px 'Inter Variable', Inter, sans-serif; }
	.tab[aria-current='page'] { background: #e6e8ee; color: #0e1014 !important; border-color: #e6e8ee; }
	.list { display: flex; flex-direction: column; }
	.item { display: block; padding: 12px; border-top: 1px solid #1f232c; border-radius: 0; }
	.item[aria-current='true'] { background: #1a1e27; border-radius: 10px; border-top-color: transparent; }
	.fields { display: flex; flex-direction: column; gap: 14px; }
	.field { display: flex; flex-direction: column; gap: 8px; padding-bottom: 14px; border-bottom: 1px solid #1f232c; }
	.modes { display: flex; gap: 6px; }
	.mode { padding: 6px 12px; border-radius: 99px; border: 1px solid #2a2f3a; background: transparent; color: #9aa1af; font: 600 12px 'Inter Variable', Inter, sans-serif; cursor: pointer; }
	.mode[aria-checked='true'] { background: #2a2140; border-color: #6b4fa8; color: #e6e8ee; }
	.value { flex: 1; }
	.value.override { border-color: #c49bff; }
	.hint { max-width: 220px; }
	.okbox { padding: 12px 14px; border-radius: 10px; background: #15291f; color: #7ee2a8; font-size: 13px; }
	.inline { display: inline; }
	.linkbtn { background: none; border: 0; padding: 0; color: #c9ceda; font: inherit; cursor: pointer; text-decoration: underline; }
	.dropzone { display: flex; flex-direction: column; gap: 4px; align-items: center; justify-content: center; width: 320px; max-width: 100%; height: 120px; border: 1px dashed #2a2f3a; border-radius: 10px; color: #c9ceda; font-size: 14px; cursor: pointer; text-align: center; }
	.dropzone input { position: absolute; width: 1px; height: 1px; opacity: 0; }
	.preview { width: 220px; height: 110px; object-fit: cover; border-radius: 10px; }
</style>
