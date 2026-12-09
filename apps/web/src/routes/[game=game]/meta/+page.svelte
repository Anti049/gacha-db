<!-- Meta & Patch: what moved since the last tier snapshot, the teams people use, and your own tier list. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { rootUrl } from '#lib/hosts.ts';
	import SafeMarkdown from '#lib/ui/ai/SafeMarkdown.svelte';
	import { Icon } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const name = (id: string) => data.chars[id]?.name ?? id;
	const chars = $derived(Object.values(data.chars).sort((a, b) => a.name.localeCompare(b.name)));
</script>

<h1 class="display">Meta &amp; Patch</h1>
{#if data.ai || data.patch}
	<section class="card pad">
		<div class="row">
			<h2 class="display h2">{data.patch ? `What ${data.patch.version} means for you` : 'Patch impact'} <span class="ai-tag">AI</span></h2>
			<span class="grow"></span>
			{#if data.isAdmin && data.ai}<form method="POST" action="?/patch" use:enhance><button class="btn btn-ghost small">{data.patch ? 'Write again' : 'Write it now'}</button></form>{/if}
		</div>
		{#if data.patch}
			<SafeMarkdown text={data.patch.markdown} />
			<p class="small muted">Written by {data.patch.model} on {new Date(data.patch.createdAt).toLocaleDateString()} · tools used: {data.patch.tools.join(', ') || 'none'}</p>
		{:else}<p class="muted">Written automatically when the next version is announced.</p>{/if}
	</section>
{/if}
<div class="grid">
	<section class="card pad">
		<h2 class="display h2">Tier moves</h2>
		{#if data.dates.length < 2}<p class="muted">Moves appear once there are two tier snapshots (the meta job runs every 6 hours).</p>{/if}
		{#each data.moves as m (m.id)}<p class="row"><Icon src={data.chars[m.id]?.iconUrl ?? null} name={name(m.id)} size={32} /><a class="link" href="{data.base}/agent/{m.id}">{name(m.id)}</a><span class="mono">{m.from} → {m.to}</span></p>{/each}
	</section>
	<section class="card pad">
		<h2 class="display h2">Most used teams</h2>
		{#each data.usage as u (u.stage + u.members.join())}<p class="row small"><span class="mono">{u.appearance}%</span>{u.members.map(name).join(' · ')} <span class="muted">{u.stage}</span></p>{:else}<p class="muted">No usage data yet.</p>{/each}
	</section>
</div>
<section class="card pad">
	<h2 class="display h2">My tier list</h2>
	<p class="small muted">Your own tiers, kept with your profile. {#if !data.beta}Beta data is off (turn it on in <a class="link" href={rootUrl('/settings')}>Settings</a>).{/if}</p>
	<div class="mine">
		{#each chars as c (c.id)}
			<form method="POST" action="?/myTier" use:enhance class="row small">
				<input type="hidden" name="id" value={c.id} />
				<label for="t-{c.id}" class="grow">{c.name}</label>
				<select id="t-{c.id}" class="input" name="tier" value={data.myTiers[c.id] ?? ''} onchange={(e) => (e.currentTarget as HTMLSelectElement).form?.requestSubmit()}>
					{#each ['', 'T0', 'T0.5', 'T1', 'T1.5', 'T2', 'T3'] as tier (tier)}<option value={tier}>{tier || '—'}</option>{/each}
				</select>
			</form>
		{/each}
	</div>
</section>

<style>
	.ai-tag { font-family: var(--font-mono, monospace); font-size: 0.7rem; padding: 1px 6px; border: 1px solid var(--accent); color: var(--accent); border-radius: 4px; vertical-align: middle; }
	.grow { flex: 1; }
	h1 { font-size: 2.6rem; margin: 0 0 12px; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); gap: 12px; margin-bottom: 12px; }
	.pad { padding: 16px; display: flex; flex-direction: column; gap: 6px; }
	.h2 { font-size: 1.3rem; margin: 0; }
	.row { display: flex; gap: 8px; align-items: center; margin: 0; }
	.mine { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 4px 16px; }
	.grow { flex: 1; }
	.muted { color: var(--muted); }
	.small { font-size: 0.82rem; }
</style>
