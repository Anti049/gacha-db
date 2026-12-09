<!-- Goals & Farming: add an agent goal, see the Battery plan grouped by activity, and keep inventory counts. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { Icon } from '@gp/ui';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const chars = $derived(Object.values(data.chars).sort((a, b) => a.name.localeCompare(b.name)));
</script>

<h1 class="display">Goals &amp; Farming</h1>
<div class="grid">
	<section class="card pad">
		<h2 class="display h2">Goals</h2>
		<form method="POST" action="?/add" use:enhance class="row">
			<select class="input" name="id" aria-label="Agent"><option value="">Add an agent to build…</option>{#each chars as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select>
			<button class="btn">Add goal</button>
		</form>
		{#each data.goals as g (g.id)}
			<div class="row card-2 goal">
				<Icon src={data.chars[g.characterId]?.iconUrl ?? null} name={data.chars[g.characterId]?.name ?? g.characterId} size={36} />
				<a class="link" href="{data.base}/agent/{g.characterId}">{data.chars[g.characterId]?.name ?? g.characterId}</a>
				<span class="small muted">Lv. 60, skills and core · {g.cost.length} materials</span>
				<form method="POST" action="?/remove" use:enhance><input type="hidden" name="id" value={g.id} /><button class="chip" aria-label="Remove goal">✕</button></form>
			</div>
		{:else}<p class="muted">No goals yet.</p>{/each}
	</section>
	<section class="card pad">
		<h2 class="display h2">Farming plan</h2>
		<p class="big display">{data.plan.days} <span class="label">days of Battery</span></p>
		<p class="small muted">{data.plan.totalBattery} Battery at 240 a day. Run costs and drops are estimates you can edit in Settings.</p>
		{#each data.plan.activities as a (a.activity)}
			<div class="act card-2"><b>{a.activity}</b><span class="mono">{a.runs} runs · {a.battery} Battery</span><span class="small muted">{a.items.map((i) => `${i.name} ×${i.need}`).join(', ')}</span></div>
		{/each}
		{#if data.plan.unplanned.length}<p class="small muted">Not from Battery: {data.plan.unplanned.map((u) => `${u.name} ×${u.need}`).join(', ')}</p>{/if}
	</section>
</div>

{#if data.proposals.length}
	<section class="card pad">
		<div class="row">
			<h2 class="display h2 grow">Counts read from screenshots <span class="tag" style="color:var(--warn)">OCR</span></h2>
			<form method="POST" action="?/proposals" use:enhance><input type="hidden" name="id" value="all" /><input type="hidden" name="decision" value="confirm" /><button class="btn">Confirm all</button></form>
			<form method="POST" action="?/proposals" use:enhance><input type="hidden" name="id" value="all" /><input type="hidden" name="decision" value="reject" /><button class="btn btn-ghost">Reject all</button></form>
		</div>
		<p class="small muted">An experiment: the dailies VM photographed your inventory and these numbers were read from the pictures. Check them before confirming.</p>
		{#each data.proposals as p (p.id)}
			<div class="row small">
				<span class="grow">{p.materialId}</span><span class="mono">{p.current} → {p.count}</span>
				<form method="POST" action="?/proposals" use:enhance><input type="hidden" name="id" value={p.id} /><input type="hidden" name="decision" value="confirm" /><button class="btn btn-ghost">Confirm</button></form>
				<form method="POST" action="?/proposals" use:enhance><input type="hidden" name="id" value={p.id} /><input type="hidden" name="decision" value="reject" /><button class="btn btn-ghost">Reject</button></form>
			</div>
		{/each}
	</section>
{/if}

<section class="card pad">
	<h2 class="display h2">Inventory</h2>
	<div class="inv">
		{#each data.inventory as m (m.name)}
			<form method="POST" action="?/inventory" use:enhance class="row">
				<input type="hidden" name="name" value={m.name} />
				<label for="inv-{m.name}" class="small grow">{m.name}</label>
				<input id="inv-{m.name}" class="input num" name="count" type="number" min="0" value={m.count} onchange={(e) => (e.currentTarget as HTMLInputElement).form?.requestSubmit()} />
			</form>
		{:else}<p class="muted">Add a goal to see the materials it needs.</p>{/each}
	</div>
</section>

<style>
	h1 { font-size: 2.6rem; margin: 0 0 12px; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); gap: 12px; margin-bottom: 12px; }
	.pad { padding: 16px; display: flex; flex-direction: column; gap: 8px; }
	.h2 { font-size: 1.3rem; margin: 0; }
	.row { display: flex; gap: 8px; align-items: center; }
	.goal { padding: 6px 8px; }
	.goal .small { flex: 1; }
	.big { font-size: 2.6rem; color: var(--accent); margin: 0; }
	.act { display: flex; flex-direction: column; gap: 2px; padding: 8px; }
	.inv { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 6px 16px; }
	.grow { flex: 1; }
	.num { width: 100px; }
	.muted { color: var(--muted); }
	.small { font-size: 0.8rem; }
</style>
