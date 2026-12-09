<!-- Database: the shared page for one kind, with the selected item. -->
<script lang="ts">
	import DatabasePage from '@gp/ui/pages/DatabasePage.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<DatabasePage v={data.v} base={data.base} meta={data.meta} />
