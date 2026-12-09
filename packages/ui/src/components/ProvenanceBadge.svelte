<!-- Where a value came from: OFFICIAL / COMMUNITY / OCR / EST / BETA / YOURS, from the provenance confidence. -->
<script lang="ts">
	let { confidence, source = '' }: { confidence: string; source?: string } = $props();
	const LABEL: Record<string, [string, string]> = {
		official: ['Official', 'var(--good)'],
		community: ['Community', 'var(--link)'],
		ocr: ['OCR', 'var(--warn)'],
		estimate: ['Est', 'var(--warn)'],
		beta: ['Beta', 'var(--bad)'],
		user: ['Yours', 'var(--ink)']
	};
	const l = $derived(LABEL[confidence] ?? [confidence, 'var(--muted)']);
</script>

<span class="tag" style="color:{l[1]}" title={source ? `From ${source}` : undefined}>{l[0]}</span>
