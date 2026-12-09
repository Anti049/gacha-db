<!--
  The ZZZ mockups' agent square: a flat colour by attribute with the agent's initials in Anton; the
  portrait fills it when there is one. Sizes follow the mockups (64 for banners, 44 for teams, 36 lists).
-->
<script lang="ts">
	import { ATTRIBUTE_COLOR } from '../data/colors';
	let { name, src = null, attribute = null, size = 44 }: { name: string; src?: string | null; attribute?: string | null; size?: number } = $props();
	const initials = $derived(name.replace(/[^\p{L}\s]/gu, '').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || name.slice(0, 2).toUpperCase());
	const two = $derived(initials.length === 1 ? name.slice(0, 2).toUpperCase() : initials);
</script>

<span class="zz-tile" style="width: {size}px; height: {size}px; background: {ATTRIBUTE_COLOR[attribute ?? ''] ?? '#C9C9C2'}; font-size: {Math.round(size * 0.4)}px" title={name}>
	{#if src}<img {src} alt={name} loading="lazy" width={size} height={size} />{:else}<span aria-hidden="true">{two}</span><span class="sr-only">{name}</span>{/if}
</span>
