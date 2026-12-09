<!-- Character or item portrait with a rarity frame. Falls back to initials when there is no image. -->
<script lang="ts">
	let { src = null, name, rarity = null, size = 48 }: { src?: string | null; name: string; rarity?: string | null; size?: number } = $props();
	const initials = $derived(name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase());
	const frame = $derived(rarity === 'S' ? 'var(--rank-s)' : rarity === 'A' ? 'var(--rank-a)' : rarity === 'B' ? 'var(--rank-b)' : 'var(--line)');
</script>

<span class="icon" style="width:{size}px;height:{size}px;border-color:{frame}">
	{#if src}
		<img {src} alt={name} loading="lazy" width={size} height={size} />
	{:else}
		<span aria-hidden="true" style="font-size:{Math.round(size / 2.6)}px">{initials}</span>
		<span class="sr-only">{name}</span>
	{/if}
</span>

<style>
	.icon {
		display: inline-grid; place-items: center; flex: none; overflow: hidden; border-radius: 8px; border: 2px solid; background: #222;
		font-family: var(--font-head); color: var(--ink);
	}
	img { width: 100%; height: 100%; object-fit: cover; }
</style>
