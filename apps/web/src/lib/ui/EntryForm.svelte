<!--
  The manual-entry form (Phase 8.8), drawn from the kind's field list in @gp/core. Each input shows the
  value now in the database and which source set it; the admin picks override (always wins) or fallback
  (only until a source has a value).
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import type { FieldSpec } from '@gp/core';
	let {
		fields,
		values = {},
		owners = {},
		creating,
		errors = []
	}: { fields: FieldSpec[]; values?: Record<string, unknown>; owners?: Record<string, string>; creating: boolean; errors?: string[] } = $props();

	/** The value as the input shows it. */
	function shown(f: FieldSpec): string {
		const v = values[f.name];
		if (v == null) return '';
		if (f.type === 'list' && Array.isArray(v)) return v.join(', ');
		if (f.type === 'json') return JSON.stringify(v, null, 2);
		if (f.type === 'boolean') return v ? 'yes' : 'no';
		if (f.type === 'number' && typeof v === 'object') return String((v as { amount?: number }).amount ?? '');
		if (f.type === 'datetime') return String(v).slice(0, 16);
		return String(v);
	}
</script>

<form method="POST" action="?/save" use:enhance class="card pad form">
	{#each fields as f (f.name)}
		<label class="field">
			<span class="row">
				<span class="grow">{f.label}{#if creating && f.required} <span class="err" aria-hidden="true">*</span>{/if}</span>
				{#if owners[f.name]}<span class="small muted">from {owners[f.name]}</span>{/if}
			</span>
			{#if f.type === 'select'}
				<select class="input" name={f.name} value={shown(f)} required={creating && f.required}>
					<option value="">—</option>
					{#each f.options ?? [] as o (o)}<option value={o}>{o}</option>{/each}
				</select>
			{:else if f.type === 'boolean'}
				<select class="input" name={f.name} value={shown(f)} required={creating && f.required}><option value="">—</option><option value="yes">Yes</option><option value="no">No</option></select>
			{:else if f.type === 'longtext' || f.type === 'json'}
				<textarea class="input" name={f.name} rows={f.type === 'json' ? 6 : 3} value={shown(f)}></textarea>
			{:else}
				<input class="input" name={f.name} value={shown(f)} type={f.type === 'datetime' ? 'datetime-local' : f.type === 'number' ? 'number' : 'text'} required={creating && f.required} readonly={!creating && f.name === 'id'} />
			{/if}
			{#if f.help || f.type === 'datetime'}<span class="small muted">{f.help ?? ''}{f.type === 'datetime' ? ' (UTC)' : ''}</span>{/if}
		</label>
	{/each}
	<fieldset class="row mode">
		<legend class="small muted">How should this value be used?</legend>
		<label class="row"><input type="radio" name="mode" value="fallback" checked /> Fallback: only until a source has it</label>
		<label class="row"><input type="radio" name="mode" value="override" /> Override: wins over every source</label>
	</fieldset>
	<label class="field">Note <input class="input" name="note" placeholder="Where this came from (optional)" /></label>
	{#if errors.length}<ul class="err" role="alert">{#each errors as e (e)}<li>{e}</li>{/each}</ul>{/if}
	<div class="row"><button class="btn">Save</button>{#if !creating}<span class="small muted">Only the fields you change are saved.</span>{/if}</div>
</form>

<style>
	.form { gap: 12px; }
	.field { display: flex; flex-direction: column; gap: 4px; font-size: 0.85rem; }
	.mode { border: 1px solid var(--line); border-radius: 8px; padding: 8px 12px; flex-direction: column; align-items: flex-start; }
	textarea { font-family: inherit; resize: vertical; }
</style>
