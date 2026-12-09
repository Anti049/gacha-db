<!-- Admin shell: a top bar with the four admin pages. The styles here are shared by every admin page. -->
<script lang="ts">
	import { page } from '$app/state';
	let { children } = $props();
	const NAV = [
		['/admin', 'Inbox'],
		['/admin/data/zzz/characters', 'Data'],
		['/admin/import', 'Import'],
		['/admin/images', 'Images'],
		['/admin/automation', 'Automation']
	] as const;
	const current = (href: string) => (href === '/admin' ? page.url.pathname === '/admin' : page.url.pathname.startsWith(href.split('/').slice(0, 3).join('/')));
</script>

<div class="admin">
	<nav class="bar" aria-label="Admin">
		<a class="link" href="/settings">← Settings</a>
		<strong class="display">Admin</strong>
		{#each NAV as [href, label] (href)}<a {href} class="nav" aria-current={current(href) ? 'page' : undefined}>{label}</a>{/each}
	</nav>
	<main id="main" class="wrap">{@render children()}</main>
</div>

<style>
	.bar { display: flex; gap: 14px; align-items: center; padding: 12px 20px; border-bottom: 1px solid var(--line); }
	.bar strong { font-size: 1.4rem; margin-right: 8px; }
	.nav { color: var(--muted); text-decoration: none; font-weight: 600; }
	.nav[aria-current='page'] { color: var(--ink); text-decoration: underline; text-underline-offset: 6px; text-decoration-color: var(--accent); }
	.wrap { max-width: 1100px; margin: 0 auto; padding: 20px 20px 60px; display: flex; flex-direction: column; gap: 12px; }
	.admin :global(h1) { font-size: 2.2rem; margin: 0; }
	.admin :global(.pad) { padding: 16px; display: flex; flex-direction: column; gap: 8px; }
	.admin :global(.h2) { font-size: 1.2rem; margin: 0; }
	.admin :global(table) { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
	.admin :global(th), .admin :global(td) { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
	.admin :global(th) { color: var(--muted); font-weight: 600; }
	.admin :global(.row) { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
	.admin :global(.grow) { flex: 1; }
	.admin :global(.muted) { color: var(--muted); }
	.admin :global(.small) { font-size: 0.8rem; }
	.admin :global(.err) { color: var(--bad); }
	.admin :global(.ok) { color: var(--good); }
	.admin :global(.tabs) { display: flex; gap: 6px; flex-wrap: wrap; }
	.admin :global(.tabs a) { padding: 4px 10px; border: 1px solid var(--line); border-radius: 999px; text-decoration: none; color: var(--muted); }
	.admin :global(.tabs a[aria-current='page']) { color: var(--accent-ink); background: var(--accent); border-color: var(--accent); }
	.admin :global(code) { font-size: 0.8rem; }
</style>
