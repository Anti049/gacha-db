<!-- Sign-in, or "create the first account" on a fresh install. -->
<script lang="ts">
	import '#lib/ui/sys.css';
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Sign in · Gacha Planner</title></svelte:head>

<!-- No mockup for sign-in: it uses the system pages' look (Inter, Space Grotesk, the dark cards). -->
<div class="sys" style="align-items: center; justify-content: center; padding: 20px">
	<main id="main" class="sys-card" style="width: min(400px, 100%); gap: 14px">
		<div class="sys-brand" style="padding: 0">Gacha Planner</div>
		<h1 class="sys-h1" style="font-size: 26px; margin: 0">{data.firstRun ? 'Create the first account' : 'Sign in'}</h1>
		{#if data.firstRun}<p class="sys-note">This account becomes the admin. Profiles you already have move to it.</p>{/if}
		<form method="POST" use:enhance style="display: flex; flex-direction: column; gap: 12px">
			<input type="hidden" name="next" value={data.next} />
			<label class="sys-field">Name<input class="sys-input" name="name" autocomplete="username" required /></label>
			<label class="sys-field">Password<input class="sys-input" name="password" type="password" autocomplete={data.firstRun ? 'new-password' : 'current-password'} minlength={data.firstRun ? 10 : undefined} required /></label>
			{#if form?.error}<p class="sys-bad sys-note" role="alert">{form.error}</p>{/if}
			<button class="sys-btn primary wide">{data.firstRun ? 'Create account' : 'Sign in'}</button>
		</form>
	</main>
</div>
