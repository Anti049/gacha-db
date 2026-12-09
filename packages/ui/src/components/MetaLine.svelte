<!-- The mockups' line above each game page title: "ZENLESS ZONE ZERO · v3.4 · synced 2h ago". -->
<script lang="ts">
	let { meta }: { meta: { version: string | null; syncedAt: string } | null | undefined } = $props();
	const ago = (iso: string) => {
		const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
		return m < 60 ? `${m}m ago` : m < 48 * 60 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
	};
</script>

{#if meta}<div class="zz-meta">ZENLESS ZONE ZERO{meta.version ? ` · v${meta.version}` : ''} · synced {ago(meta.syncedAt)}</div>{/if}
