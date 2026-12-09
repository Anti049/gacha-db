<!-- AI summary of the team in the builder (Phase 9.5): fetched when the team changes, cached on the server. -->
<script lang="ts">
	let { ids, game }: { ids: string[]; game: string } = $props();
	let text = $state('');
	let err = $state('');
	let loading = $state(false);
	$effect(() => {
		const body = JSON.stringify({ ids, game });
		const ctl = new AbortController();
		loading = true;
		err = '';
		fetch('/api/ai/summary', { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: ctl.signal })
			.then(async (r) => {
				const b = await r.json().catch(() => ({}));
				if (r.ok) text = b.text;
				else err = b.message ?? `Error ${r.status}`;
			})
			.catch(() => {})
			.finally(() => (loading = false));
		return () => ctl.abort();
	});
</script>

<div class="summary card-2" aria-live="polite">
	<span class="ai-tag">AI</span>
	{#if loading}<span class="muted">Summarising…</span>{:else if err}<span class="err">{err}</span>{:else}<span>{text}</span>{/if}
</div>

<style>
	.summary { padding: 10px; display: flex; gap: 8px; align-items: flex-start; font-size: 0.88rem; line-height: 1.5; margin-top: 8px; }
	.muted { color: var(--muted); }
	.err { color: var(--bad); }
	.ai-tag { flex: none; font-family: var(--font-mono, monospace); font-size: 0.7rem; padding: 1px 6px; border: 1px solid var(--accent); color: var(--accent); border-radius: 4px; }
</style>
