<!-- Offline goals (12C): list, add an agent goal, remove. Each change is marked until it is sent. -->
<script lang="ts">
	import { offlineEdits } from '#lib/edits.ts';
	let { data } = $props();
</script>

<section class="wrap">
	<p class="zz-monos zz-dim">YOUR PLAN</p>
	<h1 class="zz-h">GOALS</h1>
	<form method="POST" action="{data.base}/goals?/add" use:offlineEdits class="zz-row add">
		<select class="zz-input" name="id" aria-label="Agent" required>
			<option value="">Pick an agent…</option>
			{#each data.agents as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
		</select>
		<button class="zz-btn on">Add a goal</button>
	</form>
	{#if data.goals.length}
		<ul class="list">
			{#each data.goals as g (g.id)}
				<li class="zz-card zz-row">
					<span class="name">{g.name}</span>
					<span class="zz-mono zz-dim">Lv {g.target.level ?? 60}{g.dueAt ? ` · by ${g.dueAt.slice(0, 10)}` : ''}</span>
					{#if g.unsent}<span class="zz-tag zz-orange">not sent yet</span>{/if}
					<form method="POST" action="{data.base}/goals?/remove" use:offlineEdits>
						<input type="hidden" name="id" value={g.id} />
						<button class="zz-btn sm" aria-label="Remove goal for {g.name}">✕</button>
					</form>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="zz-sub">No goals yet.</p>
	{/if}
</section>

<style>
	.wrap { padding: 24px; display: flex; flex-direction: column; gap: 16px; max-width: 760px; }
	.add { gap: 10px; }
	.list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
	.list li { gap: 14px; align-items: center; padding: 12px 16px; }
	.name { flex: 1; font: 700 15px 'Archivo Variable', sans-serif; }
</style>
