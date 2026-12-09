<script lang="ts">
	import { enhance } from '$app/forms';
	import PullsPage from '@gp/ui/pages/PullsPage.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

{#if data.rules}<PullsPage v={data.v} rules={data.rules} base={data.base} {enhance} />{/if}
