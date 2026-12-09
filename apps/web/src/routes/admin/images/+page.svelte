<!-- Upload images (PNG, JPEG or WebP, up to 5 MB; stored as WebP) and copy their path into a Data form's Icon field. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>{data.title}</title></svelte:head>
<h1 class="display">Images</h1>
<form method="POST" enctype="multipart/form-data" use:enhance class="card pad">
	<div class="row"><input type="file" name="file" accept="image/png,image/jpeg,image/webp" required aria-label="Image" /><button class="btn">Upload</button></div>
	<p class="small muted">PNG, JPEG or WebP up to 5 MB. Images are re-encoded to WebP and scaled to at most 1024 px. Use the path in an Icon field.</p>
	{#if form?.error}<p class="err" role="alert">{form.error}</p>{/if}
	{#if form?.path}<p class="ok" role="status">Uploaded: <code>{form.path}</code></p>{/if}
</form>
<section class="grid">
	{#each data.assets as a (a.hash)}
		<figure class="card tile">
			<img src="/assets/{a.hash}" alt={a.originalName ?? ''} loading="lazy" />
			<figcaption class="small"><span>{a.originalName}</span><code>/assets/{a.hash.slice(0, 12)}…</code><button class="btn btn-ghost small" onclick={() => navigator.clipboard.writeText(`/assets/${a.hash}`)}>Copy path</button></figcaption>
		</figure>
	{:else}<p class="muted">No uploads yet.</p>{/each}
</section>

<style>
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 10px; }
	.tile { margin: 0; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
	.tile img { width: 100%; aspect-ratio: 1; object-fit: contain; background: var(--panel-2, transparent); border-radius: 6px; }
	figcaption { display: flex; flex-direction: column; gap: 4px; overflow: hidden; }
	figcaption span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
