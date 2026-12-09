<!-- Any other page (Today, Goals, Calendar, News…) needs live data from your server. -->
<script lang="ts">
	let { data } = $props();
</script>

<h1 class="zz-h1">Needs your server</h1>
<p class="zz-lead">This page shows live data from your server, so it opens again when the app is back online.</p>
<a class="zz-btn" href={data.base}>Back to the Dashboard</a>
