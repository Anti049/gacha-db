<!-- Bulk import: CSV or JSON, checked row by row; a dry run reports what would happen without saving. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	const bad = $derived((form?.rows ?? []).filter((r) => r.errors.length).length);
</script>

<svelte:head><title>{data.title}</title></svelte:head>
<h1 class="display">Import</h1>
<p class="small muted">CSV needs a header row with the field names from the Data forms (lists go inside quotes, comma-separated). JSON is an array of records. Nothing is saved while any row has an error.</p>

<form method="POST" enctype="multipart/form-data" use:enhance class="card pad">
	<div class="row">
		<label class="row">Game <select class="input" name="game"><option value="zzz">Zenless Zone Zero</option></select></label>
		<label class="row">Kind <select class="input" name="kind">{#each data.kinds as k (k)}<option value={k}>{k}</option>{/each}</select></label>
		<label class="row">Mode <select class="input" name="mode"><option value="fallback">Fallback</option><option value="override">Override</option></select></label>
		<label class="row"><input type="checkbox" name="dryRun" checked /> Dry run</label>
	</div>
	<textarea class="input" name="text" rows="10" placeholder={'id,name,rarity,role,attribute,released\nvelina,Velina,S,Anomaly,Ether,no'} aria-label="Rows to import"></textarea>
	<label class="row small">Or a file <input type="file" name="file" accept=".csv,.json,text/csv,application/json" /></label>
	<div class="row"><button class="btn">Check{form?.dryRun === false ? '' : ' / import'}</button></div>
</form>

{#if form}
	<section class="card pad" aria-live="polite">
		{#if form.parseError}<p class="err">{form.parseError}</p>
		{:else if form.saved}<p class="ok">Imported {form.saved} rows and merged them.</p>
		{:else if bad}<p class="err">{bad} of {form.rows.length} rows have errors; nothing was saved.</p>
		{:else}<p class="ok">All {form.rows.length} rows are valid. Untick "Dry run" to import them.</p>{/if}
		{#if form.rows.length}
			<table>
				<thead><tr><th>Row</th><th>ID</th><th>Action</th><th>Problems</th></tr></thead>
				<tbody>
					{#each form.rows as r (r.line)}
						<tr><td>{r.line}</td><td><code>{r.entityId}</code></td><td>{r.action}</td><td class={r.errors.length ? 'err' : 'ok'}>{r.errors.join('; ') || 'OK'}</td></tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</section>
{/if}
