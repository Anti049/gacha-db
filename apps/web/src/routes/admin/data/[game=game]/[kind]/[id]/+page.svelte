<!-- Edit one record: active manual entries (with Clear) above the form. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import EntryForm from '#lib/ui/EntryForm.svelte';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	const errors = $derived(form && 'errors' in form ? (form.errors as string[]) : []);
</script>

<svelte:head><title>{data.title}</title></svelte:head>
<a class="link" href="/admin/data/{page.params.game}/{page.params.kind}">← {page.params.kind}</a>
<h1 class="display">{String(data.values.name ?? data.values.channelName ?? page.params.id)}</h1>
{#if form && 'saved' in form}<p class="ok" role="status">Saved and merged.</p>{/if}
{#if form && 'cleared' in form}<p class="ok" role="status">Cleared. The sources' values are back.</p>{/if}

{#if data.entries.length}
	<section class="card pad">
		<h2 class="display h2">Manual entries</h2>
		<table>
			<thead><tr><th>Mode</th><th>Fields</th><th>Note</th><th>Added</th><th></th></tr></thead>
			<tbody>
				{#each data.entries as e (e.id)}
					<tr>
						<td>{e.mode}</td>
						<td><code>{Object.keys(e.fields).filter((k) => k !== 'id' && k !== 'kind').join(', ')}</code></td>
						<td class="small">{e.note ?? ''}</td>
						<td class="small muted">{new Date(e.createdAt).toLocaleString()}</td>
						<td><form method="POST" action="?/clear" use:enhance><input type="hidden" name="entry" value={e.id} /><button class="btn btn-ghost">Clear</button></form></td>
					</tr>
				{/each}
			</tbody>
		</table>
	</section>
{/if}

<EntryForm fields={data.fields} values={data.values} owners={data.owners} creating={false} {errors} />
