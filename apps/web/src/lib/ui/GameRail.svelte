<!--
  The game rail from the ZZZ mockups: the game's emblem, "switch game" (back to the hub), one icon per page
  (icons copied from the mockups), Settings and the language. Pages that are not built yet are left out.
-->
<script lang="ts">
	import { page } from '$app/state';
	import type { GameId } from '@gp/core';
	import { GAMES, rootUrl } from '#lib/hosts.ts';

	let { game, base, pendingRules = 0, extra = [] }: { game: GameId; base: string; pendingRules?: number; extra?: string[] } = $props();
	/** [path, label, svg inner markup] — the mockups' icons (24×24, stroke 1.8). */
	const LINKS: [string, string, string][] = [
		['', 'Dashboard', '<path d="M3 11l9-8 9 8"></path><path d="M5 10v10h14V10"></path>'],
		['/today', 'Today', '<rect x="4" y="4" width="16" height="17" rx="2"></rect><path d="M8 2v4M16 2v4M8 12l2.5 2.5L16 9"></path>'],
		['/roster', 'Agents', '<circle cx="12" cy="8" r="4"></circle><path d="M4 21c0-4 4-6 8-6s8 2 8 6"></path>'],
		['/team', 'Team Builder', '<circle cx="7" cy="8" r="3"></circle><circle cx="17" cy="8" r="3"></circle><circle cx="12" cy="15" r="3"></circle><path d="M12 12v-1M9.5 9.5l1 1M14.5 9.5l-1 1"></path>'],
		['/agent', 'Agent detail', '<rect x="5" y="3" width="14" height="18" rx="2"></rect><circle cx="12" cy="10" r="3"></circle><path d="M8 17h8"></path>'],
		['/endgame', 'Endgame', '<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"></path><path d="M9 12l2 2 4-4"></path>'],
		['/pulls', 'Pulls & Resources', '<path d="M12 2l2.5 6.5L21 11l-6.5 2.5L12 20l-2.5-6.5L3 11l6.5-2.5z"></path>'],
		['/goals', 'Goals & Farming', '<circle cx="12" cy="12" r="9"></circle><circle cx="12" cy="12" r="5"></circle><circle cx="12" cy="12" r="1"></circle>'],
		['/calendar', 'Calendar', '<rect x="3" y="5" width="18" height="16" rx="2"></rect><path d="M3 10h18M8 3v4M16 3v4"></path>'],
		['/tiers', 'Free S-Rank & Tiers', '<rect x="9" y="4" width="6" height="16"></rect><rect x="3" y="10" width="6" height="10"></rect><rect x="15" y="13" width="6" height="7"></rect>'],
		['/meta', 'Meta & Patch', '<path d="M3 17l6-6 4 4 8-8"></path><path d="M15 7h6v6"></path>'],
		['/database', 'Database', '<ellipse cx="12" cy="5" rx="8" ry="3"></ellipse><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"></path><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"></path>'],
		['/activities', 'Activities', '<path d="M5 21V4"></path><path d="M5 4h12l-2 4 2 4H5"></path>'],
		['/news', 'News', '<rect x="3" y="4" width="15" height="16" rx="2"></rect><path d="M18 8h3v10a2 2 0 0 1-2 2"></path><path d="M7 8h7M7 12h7M7 16h4"></path>'],
		['/timeline', 'Patch Timeline', '<path d="M3 12h18"></path><circle cx="7" cy="12" r="2"></circle><circle cx="13" cy="12" r="2"></circle><circle cx="19" cy="12" r="2"></circle><path d="M7 5v5M13 14v5M19 5v5"></path>'],
		['/guides', 'Guides', '<path d="M4 4h6a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4z"></path><path d="M20 4h-6a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h7z"></path>'],
	];
	/** The knowledge-hub pages appear once their routes exist (listed in `extra`). */
	const LATER = new Set(['/activities', '/news', '/timeline', '/guides']);
	const shown = $derived(LINKS.filter(([p]) => !LATER.has(p) || extra.includes(p)));
	const here = $derived(page.url.pathname.replace(new RegExp(`^/${game}`), '') || '');
	const active = (p: string) => (p === '' ? here === '' || here === '/' : here === p || here.startsWith(`${p}/`));
	const emblem = $derived((GAMES.find((g) => g.id === game)?.short ?? game).slice(0, 1).toUpperCase());
	const svg = (inner: string) => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
</script>

<nav aria-label="{GAMES.find((g) => g.id === game)?.name ?? game} sections" class="zz-railwrap">
	<div class="zz-rail">
		<div aria-hidden="true" class="zz-emblem">{emblem}</div>
		<a href={rootUrl('/')} aria-label="Switch game" title="Switch game" class="zz-switch">{@html svg('<path d="M4 8h14l-3-3"></path><path d="M20 16H6l3 3"></path>')}</a>
		<div class="zz-sep"></div>
		{#each shown as [p, label, icon] (p)}
			<a href="{base}{p}" aria-label={label} title={label} class="zz-navlink" aria-current={active(p) ? 'page' : undefined}>
				{@html svg(icon)}
				{#if p === '/team' && pendingRules}<span class="zz-navbadge" title="{pendingRules} rule proposals to review">{pendingRules}</span>{/if}
			</a>
		{/each}
		<div class="zz-sep"></div>
		<a href={rootUrl('/settings')} aria-label="Settings" title="Settings" class="zz-navlink">{@html svg('<circle cx="12" cy="12" r="3"></circle><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"></path>')}</a>
		<span class="zz-lang">EN</span>
	</div>
</nav>
