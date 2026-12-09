<script lang="ts">
	import DashboardPage from '@gp/ui/pages/DashboardPage.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<DashboardPage v={data.v} base={data.base} />
