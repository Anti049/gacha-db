<!-- Sign-in, or "create the first account" on a fresh install. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Sign in · Gacha Planner</title></svelte:head>

<main id="main" class="wrap">
	<form method="POST" use:enhance class="card box">
		<h1 class="display">{data.firstRun ? 'Create the first account' : 'Sign in'}</h1>
		{#if data.firstRun}<p class="small muted">This account becomes the admin. Profiles you already have move to it.</p>{/if}
		<input type="hidden" name="next" value={data.next} />
		<label>Name <input class="input" name="name" autocomplete="username" required /></label>
		<label>Password <input class="input" name="password" type="password" autocomplete={data.firstRun ? 'new-password' : 'current-password'} minlength={data.firstRun ? 10 : undefined} required /></label>
		{#if form?.error}<p class="err" role="alert">{form.error}</p>{/if}
		<button class="btn">{data.firstRun ? 'Create account' : 'Sign in'}</button>
	</form>
</main>

<style>
	.wrap { min-height: 100vh; display: grid; place-items: center; padding: 20px; }
	.box { width: min(380px, 100%); padding: 24px; display: flex; flex-direction: column; gap: 12px; }
	h1 { font-size: 2rem; margin: 0; }
	label { display: flex; flex-direction: column; gap: 4px; font-size: 0.85rem; }
	.err { color: var(--bad); margin: 0; }
	.muted { color: var(--muted); }
	.small { font-size: 0.82rem; margin: 0; }
</style>
