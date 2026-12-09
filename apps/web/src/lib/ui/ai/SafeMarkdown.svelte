<!--
  A tiny Markdown subset for model output (headings, bullets, **bold**), built from text nodes only: no
  {@html}, so nothing a model writes can become markup or script.
-->
<script lang="ts">
	let { text }: { text: string } = $props();
	type Block = { kind: 'h' | 'li' | 'p'; parts: { bold: boolean; s: string }[] };
	const inline = (s: string) => s.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((p) => (p.startsWith('**') && p.endsWith('**') ? { bold: true, s: p.slice(2, -2) } : { bold: false, s: p }));
	const blocks = $derived(
		text
			.split('\n')
			.map((l) => l.trim())
			.filter(Boolean)
			.map((l): Block => (/^#{1,6}\s/.test(l) ? { kind: 'h', parts: inline(l.replace(/^#+\s*/, '')) } : /^[-*•]\s/.test(l) ? { kind: 'li', parts: inline(l.replace(/^[-*•]\s*/, '')) } : { kind: 'p', parts: inline(l) }))
	);
</script>

<div class="md">
	{#each blocks as b, i (i)}
		{#if b.kind === 'h'}<h3>{#each b.parts as p, j (j)}{#if p.bold}<strong>{p.s}</strong>{:else}{p.s}{/if}{/each}</h3>
		{:else if b.kind === 'li'}<p class="li">• {#each b.parts as p, j (j)}{#if p.bold}<strong>{p.s}</strong>{:else}{p.s}{/if}{/each}</p>
		{:else}<p>{#each b.parts as p, j (j)}{#if p.bold}<strong>{p.s}</strong>{:else}{p.s}{/if}{/each}</p>{/if}
	{/each}
</div>

<style>
	.md { display: flex; flex-direction: column; gap: 4px; line-height: 1.5; font-size: 0.9rem; }
	h3 { font-size: 1rem; margin: 8px 0 2px; }
	p { margin: 0; }
	.li { padding-left: 12px; text-indent: -10px; }
</style>
