<!-- Unreachable and nothing stored yet (12B.1): say so, and let the user try again. -->
<script lang="ts">
	import { goto } from '$app/navigation';
</script>

<main class="wrap">
	<h1 class="zz-h1">No copy yet</h1>
	<p class="zz-lead">Your server cannot be reached, and this device has not downloaded a copy of your data yet. Open the app once while your server is reachable, and it keeps a copy from then on.</p>
	<div class="zz-row" style="gap: 8px">
		<button class="zz-btn on" type="button" onclick={() => goto('/', { replaceState: true })}>Retry</button>
		<a class="zz-btn" href="/connect">Change server</a>
	</div>
</main>

<style>
	.wrap { max-width: 560px; margin: 0 auto; padding: 48px 24px; display: flex; flex-direction: column; gap: 14px; }
</style>
