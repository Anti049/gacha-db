<!-- A wiki page as stored: lead, infobox facts, sections, and the CC BY-SA credit linking the original. -->
<script lang="ts">
	import { MetaLine } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const facts = $derived(Object.entries(data.p.facts));
</script>

<header>
	<MetaLine meta={data.meta} />
	<span class="zz-monob zz-lime" style="display: block; margin-top: 8px">{data.p.kind.toUpperCase()}</span>
	<h1 class="zz-h1" style="margin-top: 4px">{data.p.title}</h1>
</header>

<div class="zz-cols" style="gap: 16px; align-items: flex-start">
	<section class="zz-card" style="flex: 2 1 560px; color: #f1f1ec">
		{#if data.p.summary}<p class="lead">{data.p.summary}</p>{/if}
		{#each data.p.sections as s (s.heading)}<h2 class="zz-h3">{s.heading}</h2><p class="txt">{s.text}</p>{/each}
		<span class="zz-monos">FROM THE ZZZ WIKI · <a href={data.p.url} target="_blank" rel="noreferrer" style="color: inherit; text-decoration: underline">{data.p.title.toUpperCase()}</a> · CC BY-SA 3.0</span>
	</section>
	{#if facts.length}
		<aside class="zz-card" style="flex: 1 1 280px">
			{#each facts as [k, v] (k)}<div class="zz-line" style="flex-direction: column; gap: 2px"><span class="zz-monos">{k.toUpperCase()}</span><span style="color: #f1f1ec">{v}</span></div>{/each}
		</aside>
	{/if}
</div>

<style>
	.lead { font-size: 17px; margin: 0; line-height: 1.5; }
	.txt { margin: 0; white-space: pre-line; line-height: 1.55; font-size: 15px; }
</style>
