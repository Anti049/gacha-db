<!-- An admin's list of one kind: search, each record's sources (Manual marked), and links to edit or add. -->
<script lang="ts">
	import { page } from '$app/state';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const base = $derived(`/admin/data/${page.params.game}`);
	const editHref = (r: { id: string; catalogKind: string | null }) => `${base}/${page.params.kind}/${encodeURIComponent(r.id)}${r.catalogKind ? `?ck=${r.catalogKind}` : ''}`;
</script>

<svelte:head><title>{data.title}</title></svelte:head>

<div class="row"><h1 class="display grow">Data</h1><a class="btn" href="{base}/{page.params.kind}/new">Add {page.params.kind === 'catalog' ? 'an item' : 'a record'}</a></div>
<nav class="tabs" aria-label="Kind">
	{#each data.kinds as k (k)}<a href="{base}/{k}" aria-current={k === page.params.kind ? 'page' : undefined}>{k}</a>{/each}
</nav>
<form class="row" method="GET"><input class="input grow" name="q" value={data.q} placeholder="Filter by name or id" aria-label="Filter" /><button class="btn btn-ghost">Filter</button></form>
<p class="small muted">{data.rows.length} records · {data.entries} active manual entries</p>

<section class="card pad">
	<table>
		<thead><tr><th>Name</th><th>ID</th><th></th><th>Sources</th><th></th></tr></thead>
		<tbody>
			{#each data.rows as r (`${r.catalogKind}:${r.id}`)}
				<tr>
					<td>{r.label}{#if r.manual} <span class="tag" style="color:var(--accent)">Manual</span>{/if}</td>
					<td><code>{r.id}</code></td>
					<td class="small muted">{r.extra}</td>
					<td class="small muted">{r.sources.join(', ')}</td>
					<td><a class="link" href={editHref(r)}>Edit</a></td>
				</tr>
			{:else}<tr><td colspan="5" class="muted">Nothing here yet.</td></tr>{/each}
		</tbody>
	</table>
</section>
