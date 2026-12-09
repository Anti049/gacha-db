<script lang="ts">
	import { enhance } from '$app/forms';
	import TeamPage from '@gp/ui/pages/TeamPage.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<TeamPage v={data.v} saved={data.saved} bangboo={data.bangboo} base={data.base} initial={data.initial} {enhance} />
