<!-- Write a guide (admins): a plain form in the zz style. -->
<script lang="ts">
	import { MetaLine } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	const chars = $derived(Object.values(data.chars).sort((a, b) => a.name.localeCompare(b.name)));
</script>

<header>
	<MetaLine meta={data.meta} />
	<h1 class="zz-h1" style="margin-top: 4px">Write a guide</h1>
</header>

<form method="POST" class="zz-card col">
	<div class="zz-row" style="gap: 12px; flex-wrap: wrap">
		<label class="col"><span class="zz-monos">CATEGORY</span><select class="zz-input" name="category">{#each data.cats as c (c)}<option value={c}>{c}</option>{/each}</select></label>
		<label class="col"><span class="zz-monos">LABEL</span><select class="zz-input" name="label">{#each data.labels as l (l)}<option value={l}>{l}</option>{/each}</select></label>
		<label class="col" style="flex: 1; min-width: 260px"><span class="zz-monos">TITLE</span><input class="zz-input" name="title" required maxlength="140" /></label>
	</div>
	<label class="col"><span class="zz-monos">AGENTS IT IS ABOUT (CTRL/CMD-CLICK FOR SEVERAL)</span><select class="zz-input" name="subjects" multiple size="6">{#each chars as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select></label>
	<label class="col"><span class="zz-monos">TEXT (MARKDOWN: ## HEADINGS, - BULLETS, **BOLD**)</span><textarea class="zz-input area" name="body" required></textarea></label>
	<div><button class="zz-btn on big">Publish</button></div>
	{#if form?.error}<p class="zz-orange" role="alert" style="margin: 0">{form.error}</p>{/if}
</form>

<style>
	.col { display: flex; flex-direction: column; gap: 6px; margin: 0; }
	.area { min-height: 320px; font-family: 'JetBrains Mono', monospace; font-size: 13px; padding: 10px; }
</style>
