<!-- Admin inbox: open data gaps (with a link to fill each), failing sources, and the audit log. -->
<script lang="ts">
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—');
</script>

<svelte:head><title>Admin · Gacha Planner</title></svelte:head>

<h1 class="display">Inbox</h1>

<section class="card pad">
	<h2 class="display h2">Missing data <span class="muted small">({data.gaps.length})</span></h2>
	{#if data.gaps.length}
		<table>
			<thead><tr><th>Game</th><th>Kind</th><th>Record</th><th>What is missing</th><th>Since</th><th></th></tr></thead>
			<tbody>
				{#each data.gaps as g (g.key)}
					<tr><td>{g.game}</td><td>{g.kind}</td><td><code>{g.entityId ?? '—'}</code></td><td>{g.reason}</td><td class="small muted">{when(g.detectedAt)}</td><td>{#if g.fix}<a class="link" href={g.fix}>Fill in</a>{/if}</td></tr>
				{/each}
			</tbody>
		</table>
	{:else}<p class="muted">Nothing missing. The check runs every hour.</p>{/if}
</section>

<section class="card pad">
	<h2 class="display h2">Sources with problems</h2>
	{#if data.sources.length}
		<table>
			<thead><tr><th>Source</th><th>Status</th><th>Failures in a row</th><th>Last error</th><th>Last OK</th></tr></thead>
			<tbody>
				{#each data.sources as s (s.source)}
					<tr><td>{s.source}</td><td class={s.status === 'ok' ? 'ok' : 'err'}>{s.status}</td><td>{s.failures}</td><td class="small">{s.lastError ?? '—'}</td><td class="small muted">{when(s.lastOk)}</td></tr>
				{/each}
			</tbody>
		</table>
	{:else}<p class="muted">Every source is healthy.</p>{/if}
</section>

<section class="card pad">
	<h2 class="display h2">Recent edits</h2>
	{#if data.edits.length}
		<table>
			<thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th></tr></thead>
			<tbody>
				{#each data.edits as e (e.id)}
					<tr><td class="small muted">{when(e.at)}</td><td>{e.user}</td><td>{e.action}</td><td>{e.game ?? ''} {e.kind ?? ''} <code>{e.entityId ?? ''}</code></td></tr>
				{/each}
			</tbody>
		</table>
	{:else}<p class="muted">No edits yet.</p>{/if}
</section>
