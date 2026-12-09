<!-- Where a value came from: OFFICIAL / COMMUNITY / OCR / EST / BETA / YOURS, from the provenance confidence;
     MANUAL when an admin entered it (Phase 8.8: sources manual-override / manual-fallback). -->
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
	// A merged record's source lists every contributor ("hoyolab-news + manual-override").
	const manual = $derived(source.includes('manual-'));
	const l = $derived(manual ? (['Manual', 'var(--accent)'] as [string, string]) : (LABEL[confidence] ?? [confidence, 'var(--muted)']));
</script>

<span class="tag" style="color:{l[1]}" title={manual ? `Entered by an admin (${source === 'manual-override' ? 'overrides the sources' : 'until a source has it'})` : source ? `From ${source}` : undefined}>{l[0]}</span>
