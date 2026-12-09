<script lang="ts">
	import { MetaLine } from '@gp/ui';
	import DashboardPage from '@gp/ui/pages/DashboardPage.svelte';
	let { data } = $props();
</script>

<MetaLine meta={data.meta} />
<DashboardPage v={data.v} base={data.base} />
