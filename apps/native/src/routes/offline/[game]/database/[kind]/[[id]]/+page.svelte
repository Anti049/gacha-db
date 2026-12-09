<script lang="ts">
	import DatabasePage from '@gp/ui/pages/DatabasePage.svelte';
	let { data } = $props();
</script>

{#if data.v}
	<DatabasePage v={data.v} base={data.base} meta={data.meta} />
{:else}
	<h1 class="zz-h1">Database</h1>
	<p class="zz-sub">The {data.kind} tab comes from the wiki through your server and is not part of the offline copy.</p>
	<a class="zz-btn" href="{data.base}/database/discs">Drive Discs</a>
{/if}
