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

<div class="summary" aria-live="polite">
	<span class="hd">AI SUMMARY · EXPLAINS THE SCORE, NEVER CHANGES IT</span>
	{#if loading}<span class="dim">Summarising…</span>{:else if err}<span class="err">{err}</span>{:else}<span>{text}</span>{/if}
</div>

<style>
	/* As the Team Builder mockup: a dark lime-tinted box under the score. */
	.summary { margin-top: 12px; padding: 12px 14px; border: 1px solid #3c4a12; background: #1b2108; display: flex; flex-direction: column; gap: 6px; font-size: 14px; line-height: 1.5; color: #f1f1ec; }
	.hd { font: 700 10px 'JetBrains Mono', monospace; color: #d4f34a; letter-spacing: 0.04em; }
	.dim { color: #a3a39c; }
	.err { color: #ff8a3d; }
</style>
