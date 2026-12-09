<!--
  Automation (Phase 9B.9): the gacha-dailies VM — power, run now, per-game tasks and timeouts, the schedule,
  pauses, and the last 20 runs with failure screenshots (proxied, admin only).
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
	const gameName = (id: string) => data.games.find((g) => g.id === id)?.name ?? id;
	const mins = (s: number | null) => (s ? (s < 60 ? `${s} s` : `${Math.round(s / 60)} min`) : '');
	const lastFor = (id: string) => data.history.flatMap((r) => r.games).find((g) => g.game === id);
	const RESULT: Record<string, string> = { ok: '✓ Done', failed: '✕ Failed', skipped: '– Skipped', running: '… Running', partial: '◐ Partly done', stopped: '■ Stopped' };
</script>

<svelte:head><title>{data.title}</title></svelte:head>
<h1 class="display">Automation</h1>
<p class="small muted">In-game dailies through gacha-dailies. HoYoLAB check-in, codes and Mimo stay with the planner. These tools break the games' terms of service; this page only controls them.</p>
{#if form?.error}<p class="err" role="alert">{form.error}</p>{/if}

{#if !data.configured}
	<section class="card pad">
		<h2 class="display h2">Not connected</h2>
		<p>Set <code>DAILIES_URL</code>, <code>DAILIES_TOKEN</code> and <code>DAILIES_WEBHOOK_SECRET</code> in <code>.env</code> and restart the web app and worker. The orchestrator's side is described in <code>docs/dailies-api.md</code>.</p>
	</section>
{:else}
	{#if data.error}<section class="card pad"><p class="err">gacha-dailies is not answering: {data.error}</p></section>{/if}
	{#if data.status}
		<section class="card pad">
			<div class="row">
				<h2 class="display h2 grow">VM <span class="tag">{data.status.backend}</span></h2>
				<span class="vm" data-state={data.status.vm}>{data.status.vm}</span>
			</div>
			<div class="row">
				{#each [['start', 'Start'], ['stop', 'Shut down'], ['force-stop', 'Force off']] as [action, label] (action)}
					<form method="POST" action="?/vm" use:enhance><input type="hidden" name="action" value={action} /><button class="btn btn-ghost">{label}</button></form>
				{/each}
			</div>
			<p class="small muted">
				{#if data.status.current}Running since {when(data.status.current.startedAt)}{data.status.current.game ? ` · ${gameName(data.status.current.game)}` : ''}{data.status.current.step ? ` · ${data.status.current.step}` : ''}.
				{:else}Next scheduled run: {when(data.status.nextRun)}.{/if}
				{#if data.status.pausedUntil} Paused until {when(data.status.pausedUntil)}.{/if}
				{#if data.afterMaintenance} After the {data.afterMaintenance.version} maintenance ({when(data.afterMaintenance.at)}), {gameName(data.afterMaintenance.game)} will update and run.{/if}
			</p>
			<div class="row">
				{#if data.status.current}
					<form method="POST" action="?/stop" use:enhance><button class="btn">Stop the run</button></form>
				{:else}
					<form method="POST" action="?/run" use:enhance><button class="btn">Run all now</button></form>
					{#each data.games as g (g.id)}<form method="POST" action="?/run" use:enhance><input type="hidden" name="game" value={g.id} /><button class="btn btn-ghost">Run {g.name}</button></form>{/each}
				{/if}
			</div>
			<div class="row">
				{#if data.status.pausedUntil}
					<form method="POST" action="?/resume" use:enhance><button class="btn btn-ghost">Resume the schedule</button></form>
				{:else}
					<form method="POST" action="?/pause" use:enhance class="row"><label class="row small">Pause until <input class="input" type="datetime-local" name="until" required /> (UTC)</label><button class="btn btn-ghost">Pause</button></form>
				{/if}
			</div>
		</section>
	{/if}

	{#if data.config}
		<form method="POST" action="?/config" use:enhance class="stack">
			<section class="card pad">
				<h2 class="display h2">Schedule</h2>
				<div class="row">
					<label class="row">Run daily at <input class="input" name="runAt" value={data.config.runAt} pattern="[0-2][0-9]:[0-5][0-9]" required /></label>
					<label class="row">Retries <input class="input num" name="retries" type="number" min="0" max="5" value={data.config.retries} /></label>
				</div>
			</section>
			<div class="games">
				{#each data.games.filter((g) => data.config?.games[g.id]) as g (g.id)}
					{@const c = data.config.games[g.id]}
					{@const last = lastFor(g.id)}
					{#if c}
						<section class="card pad">
							<div class="row"><h3 class="grow">{g.name}</h3><label class="row small"><input type="checkbox" name="{g.id}.enabled" checked={c.enabled} /> Enabled</label></div>
							<p class="small muted">{g.tool}{last ? ` · last: ${RESULT[last.result] ?? last.result} ${mins(last.durationS)}` : ''}</p>
							{#each Object.entries(c.tasks) as [task, on] (task)}
								<label class="row small"><input type="checkbox" name="{g.id}.task.{task}" checked={on} /> {task.replace(/[-_]/g, ' ')}</label>
							{/each}
							<label class="row small">Timeout <input class="input num" name="{g.id}.timeoutMin" type="number" min="5" max="240" value={c.timeoutMin} /> min</label>
						</section>
					{/if}
				{/each}
			</div>
			<div><button class="btn">Save schedule and tasks</button></div>
		</form>
	{/if}
{/if}

<section class="card pad">
	<h2 class="display h2">History</h2>
	<table>
		<thead><tr><th>Started</th><th>Trigger</th><th>Result</th><th>Games</th></tr></thead>
		<tbody>
			{#each data.history as r (r.id)}
				<tr>
					<td class="small">{when(r.startedAt)}</td>
					<td class="small muted">{r.trigger}</td>
					<td>{RESULT[r.result] ?? r.result}{#if r.error}<div class="small err">{r.error}</div>{/if}</td>
					<td>
						{#each r.games as g (g.game)}
							<div class="small">
								{gameName(g.game)}: {RESULT[g.result] ?? g.result} {mins(g.durationS)}
								{#if g.error}<span class="err"> — {g.error}</span>{/if}
								{#each g.screenshots as s (s)}<a class="link" href="/admin/automation/screenshot/{encodeURIComponent(r.id)}/{encodeURIComponent(s)}" target="_blank" rel="noreferrer"> screenshot</a>{/each}
							</div>
						{/each}
					</td>
				</tr>
			{:else}<tr><td colspan="4" class="muted">No runs recorded yet.</td></tr>{/each}
		</tbody>
	</table>
</section>

<style>
	.stack { display: flex; flex-direction: column; gap: 12px; }
	.games { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
	h3 { margin: 0; font-size: 1rem; }
	.num { width: 80px; }
	.vm { font-weight: 700; text-transform: uppercase; font-size: 0.8rem; letter-spacing: 0.05em; }
	.vm[data-state='running'] { color: var(--good); }
	.vm[data-state='stopped'] { color: var(--muted); }
	.vm[data-state='unknown'] { color: var(--bad); }
</style>
