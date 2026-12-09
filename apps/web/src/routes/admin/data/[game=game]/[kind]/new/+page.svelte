<!-- New record form. -->
<script lang="ts">
	import { page } from '$app/state';
	import EntryForm from '#lib/ui/EntryForm.svelte';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>{data.title}</title></svelte:head>
<a class="link" href="/admin/data/{page.params.game}/{page.params.kind}">← {page.params.kind}</a>
<h1 class="display">New {page.params.kind === 'catalog' ? 'catalog item' : (page.params.kind ?? '').replace(/s$/, '')}</h1>
<EntryForm fields={data.fields} creating errors={form?.errors ?? []} />
