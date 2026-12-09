<!-- The system shell from the mockups (Main / Settings / Admin / Automation .dc.html): the "Gacha Planner"
     sidebar with the profile picker, the games and the system pages, then the page. -->
<script lang="ts">
	import '#lib/ui/sys.css';
	import { page } from '$app/state';
	import { GAMES, gameUrl, rootUrl } from '#lib/hosts.ts';
	import type { LayoutProps } from './$types';
	let { data, children }: LayoutProps = $props();
	const here = $derived(page.url.pathname);
	const current = (href: string) => (href === '/' ? here === '/' : here === href || here.startsWith(`${href}/`));
</script>

<div class="sys">
	<nav aria-label="App" class="sys-nav">
		<div class="sys-brand">Gacha Planner</div>
		<form method="POST" action={rootUrl('/settings?/switchProfile')}>
			<label class="sys-profile">Profile
				<select class="sys-select" name="id" value={data.profileId} onchange={(e) => (e.currentTarget as HTMLSelectElement).form?.requestSubmit()}>
					{#each data.profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
				</select>
			</label>
		</form>
		<a class="sys-link" href="/" aria-current={current('/') ? 'page' : undefined}>Overview</a>
		<div class="sys-section">Games</div>
		{#each GAMES as g (g.id)}
			<a class="sys-link" href={gameUrl(g.id)}><span class="sys-dot" style="background: {g.color}"></span>{g.name}</a>
		{/each}
		<div class="sys-section">System</div>
		<a class="sys-link" href="/accounts" aria-current={current('/accounts') ? 'page' : undefined}>Accounts &amp; imports</a>
		<a class="sys-link" href="/settings" aria-current={current('/settings') ? 'page' : undefined}>Settings &amp; data</a>
		{#if data.user?.role === 'admin'}
			<a class="sys-link" href="/admin" aria-current={current('/admin') && !current('/admin/automation') ? 'page' : undefined}>Admin &amp; data fixes{#if data.adminCount}<span class="sys-count">{data.adminCount}</span>{/if}</a>
			<a class="sys-link" href="/admin/automation" aria-current={current('/admin/automation') ? 'page' : undefined}>Automation (VM)</a>
		{/if}
	</nav>
	<main id="main" class="sys-main">{@render children()}</main>
</div>
