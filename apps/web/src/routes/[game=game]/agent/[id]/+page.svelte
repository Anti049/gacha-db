<script lang="ts">
	import { enhance } from '$app/forms';
	import AgentPage from '@gp/ui/pages/AgentPage.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<AgentPage v={data.v} base={data.base} {enhance} />
