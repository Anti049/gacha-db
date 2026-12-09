<!--
  Automation, as the mockup (Automation.dc.html): the Windows VM card (state, next run, timeout, last run;
  run, start and force off; the current step with Stop), maintenance ahead, the games with their tasks;
  then the last failure with its screenshot, the schedule and switches, and who does what.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	const when = (iso: string | null | undefined) => {
		if (!iso) return '—';
		const d = new Date(iso);
		const days = Math.round((new Date(d.toDateString()).getTime() - new Date(new Date().toDateString()).getTime()) / 86_400_000);
		const hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
		return days === 0 ? `Today ${hm}` : days === 1 ? `Tomorrow ${hm}` : days === -1 ? `Yesterday ${hm}` : `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} ${hm}`;
	};
	const gameName = (id: string) => data.games.find((g) => g.id === id)?.name ?? id;
	const mins = (s: number | null) => (s ? (s < 60 ? `${s} s` : `${Math.round(s / 60)} min`) : '');
	const lastRun = $derived(data.history.find((r) => r.result !== 'running'));
	const lastFor = (id: string) => data.history.flatMap((r) => r.games).find((g) => g.game === id);
	const lastFailure = $derived(data.history.flatMap((r) => r.games.map((g) => ({ ...g, runId: r.id, startedAt: r.startedAt }))).find((g) => g.result === 'failed'));
	const runMinutes = (r: { startedAt: string; finishedAt: string | null } | undefined) => (r?.finishedAt ? Math.round((Date.parse(r.finishedAt) - Date.parse(r.startedAt)) / 60_000) : null);
	const timeout = $derived(data.config ? Math.max(...Object.values(data.config.games).map((g) => g.timeoutMin), 0) : 45);
	const RESULT: Record<string, [string, string]> = { ok: ['✓ Done', 'ok'], failed: ['✕ Failed', 'bad'], skipped: ['Skipped', ''], running: ['Running', 'info'] };
	const submit = (e: Event) => (e.currentTarget as HTMLInputElement).form?.requestSubmit();
</script>

<svelte:head><title>Automation · Gacha Planner</title></svelte:head>

<header>
	<div class="sys-eyebrow">Admin · gacha-dailies</div>
	<h1 class="sys-h1">Automation</h1>
</header>
{#if form && 'error' in form && form.error}<p class="sys-bad" role="alert">{form.error}</p>{/if}

{#if !data.configured}
	<section class="sys-card" style="max-width: 760px">
		<h2 class="sys-h2">Not connected</h2>
		<p class="sys-note">Set <code>DAILIES_URL</code>, <code>DAILIES_TOKEN</code> and <code>DAILIES_WEBHOOK_SECRET</code> in <code>.env</code> and restart the web app and worker. The orchestrator's side is in <code>docs/dailies-api.md</code>.</p>
	</section>
{:else}
	<div class="sys-cols">
		<div class="sys-col-main">
			<section aria-labelledby="vm" class="sys-card">
				<div class="sys-h2-row">
					<h2 id="vm" class="sys-h2">Windows VM</h2>
					<span class="sys-row"><span class="pill {data.status?.vm === 'stopped' ? 'info' : ''}" style={data.status?.vm === 'stopped' ? 'background: #1A1E27; color: #E6E8EE' : ''}>Off</span><span class="pill {data.status?.vm === 'running' ? 'ok' : ''}">Running</span></span>
				</div>
				<div class="sys-small" style="color: #C9CEDA; font-size: 14px">gacha-dailies · {data.status?.backend ?? 'backend unknown'} · {data.error ? 'not answering' : 'reachable'}{data.backend ? ` at ${data.backend}` : ''}</div>
				{#if data.error}<p class="sys-bad sys-note">{data.error}</p>{/if}
				<div class="vmstats">
					<div><b>{data.status?.nextRun ? when(data.status.nextRun) : '—'}</b><span>next scheduled run</span></div>
					<div><b>{timeout} min</b><span>force-off timeout</span></div>
					<div><b>{runMinutes(lastRun) ?? '—'}{runMinutes(lastRun) !== null ? ' min' : ''}</b><span>last run{lastRun ? ` · ${lastRun.games.filter((g) => g.result === 'ok').length} of ${lastRun.games.length} games done` : ''}</span></div>
				</div>
				{#if data.status}
					<div class="sys-row">
						{#if !data.status.current}<form method="POST" action="?/run" use:enhance><button class="sys-btn primary">Run now (enabled games)</button></form>{/if}
						<form method="POST" action="?/vm" use:enhance><input type="hidden" name="action" value="start" /><button class="sys-btn">Start VM only</button></form>
						<form method="POST" action="?/vm" use:enhance><input type="hidden" name="action" value={data.status.vm === 'running' ? 'stop' : 'force-stop'} /><button class="sys-btn">{data.status.vm === 'running' ? 'Shut down' : 'Force off'}</button></form>
					</div>
					{#if data.status.current}
						<div class="step">
							<div class="sys-strong">{data.status.current.game ? gameName(data.status.current.game) : 'Starting'}{data.status.current.step ? `: ${data.status.current.step}` : ''} <span class="sys-small">· since {when(data.status.current.startedAt)}</span></div>
							<form method="POST" action="?/stop" use:enhance><button class="sys-btn">Stop run</button></form>
						</div>
					{:else if lastRun}
						<p class="sys-small" style={lastRun.result === 'ok' ? 'color: #7EE2A8' : 'color: #F5B971'}>Run {lastRun.result === 'ok' ? 'finished' : lastRun.result} {when(lastRun.finishedAt)} · results are on the Today page · VM shut down.</p>
					{/if}
				{/if}
			</section>

			{#if data.afterMaintenance}
				<section aria-labelledby="mt" class="sys-card" style="border-color: #5B4A2C">
					<div class="sys-row"><h2 id="mt" class="sys-h2" style="font-size: 16px">Maintenance ahead</h2><span class="pill warn">From official notice</span></div>
					<p style="margin: 0; font-size: 14px; line-height: 1.5">{gameName(data.afterMaintenance.game)} version {data.afterMaintenance.version} update: runs for {gameName(data.afterMaintenance.game)} are paused until {when(data.afterMaintenance.at)}. When it ends, the VM updates the game through its launcher, then runs it once.</p>
					<div class="sys-row">
						<form method="POST" action="?/resume" use:enhance><button class="sys-btn" disabled>Keep pause</button></form>
						<form method="POST" action="?/skipAfter" use:enhance><button class="sys-btn">Don't run after maintenance</button></form>
					</div>
				</section>
			{:else if data.status?.pausedUntil}
				<section class="sys-card"><div class="sys-h2-row"><span>Scheduled runs paused until <strong>{when(data.status.pausedUntil)}</strong></span><form method="POST" action="?/resume" use:enhance><button class="sys-btn">Resume</button></form></div></section>
			{/if}

			{#if data.config}
				<section aria-labelledby="gm" class="sys-card">
					<h2 id="gm" class="sys-h2">Games</h2>
					{#each data.games.filter((g) => data.config?.games[g.id]) as g (g.id)}
						{@const c = data.config.games[g.id]}
						{@const last = lastFor(g.id)}
						{#if c}
							<form method="POST" action="?/game" use:enhance class="game">
								<input type="hidden" name="game" value={g.id} />
								<input type="checkbox" name="enabled" checked={c.enabled} onchange={submit} aria-label="Run {g.name}" class="box" />
								<div style="flex: 1; min-width: 200px">
									<div><strong style="font-size: 15px">{g.name}</strong> <span class="sys-tiny">{g.tool}</span>{#if !c.enabled} <span class="pill">Disabled</span>{/if}</div>
									<div class="tasks">{#each Object.entries(c.tasks) as [task, on] (task)}<label class="sys-small"><input type="checkbox" name="task.{task}" checked={on} onchange={submit} /> {task.replace(/[-_]/g, ' ')}</label>{/each}</div>
									{#if g.id === 'zzz' && data.prefs.targets}<div class="sys-tiny">Stamina target: from your farming plan</div>{/if}
								</div>
								<div class="res">
									{#if last}<span class="pill {RESULT[last.result]?.[1] ?? ''}">{RESULT[last.result]?.[0] ?? last.result}</span>{:else}<span class="sys-tiny">No runs yet</span>{/if}
									{#if last}<span class="sys-tiny">{mins(last.durationS)}</span>{/if}
								</div>
							</form>
						{/if}
					{/each}
				</section>
			{/if}

			<section aria-labelledby="hs" class="sys-card">
				<h2 id="hs" class="sys-h2">History</h2>
				{#each data.history as r (r.id)}
					<div class="sys-line" style="align-items: flex-start">
						<div>
							<div class="sys-strong">{when(r.startedAt)} <span class="sys-tiny">· {r.trigger}</span></div>
							{#each r.games as g (g.game)}<div class="sys-small">{gameName(g.game)}: {RESULT[g.result]?.[0] ?? g.result} {mins(g.durationS)}{#if g.error}<span class="sys-bad"> — {g.error}</span>{/if}{#each g.screenshots as s (s)} · <a class="u" href="/admin/automation/screenshot/{encodeURIComponent(r.id)}/{encodeURIComponent(s)}" target="_blank" rel="noreferrer">screenshot</a>{/each}</div>{/each}
						</div>
						<span class="pill {r.result === 'ok' ? 'ok' : r.result === 'running' ? 'info' : 'bad'}">{r.result}</span>
					</div>
				{:else}<p class="sys-note">No runs recorded yet.</p>{/each}
			</section>
		</div>

		<div class="sys-col-side">
			<section aria-labelledby="lf" class="sys-card">
				<h2 id="lf" class="sys-h2">Last failure</h2>
				{#if lastFailure}
					<div style="font-size: 14px"><strong>{gameName(lastFailure.game)}</strong> · {when(lastFailure.startedAt)} · {lastFailure.error ?? 'No error text'}</div>
					{#if lastFailure.screenshots[0]}
						<img class="shot" src="/admin/automation/screenshot/{encodeURIComponent(lastFailure.runId)}/{encodeURIComponent(lastFailure.screenshots[0])}" alt="Screenshot from the VM at the moment of failure" />
					{:else}<div class="shot empty">No screenshot from this failure</div>{/if}
					<p class="sys-note">Sent to the admin alert channels with the screenshot. The next scheduled run tries again.</p>
					<form method="POST" action="?/run" use:enhance><input type="hidden" name="game" value={lastFailure.game} /><button class="sys-btn">Run {gameName(lastFailure.game)} again</button></form>
				{:else}<p class="sys-note">No failures in the last 20 runs.</p>{/if}
			</section>

			<section aria-labelledby="sc" class="sys-card">
				<h2 id="sc" class="sys-h2">Schedule</h2>
				{#if data.config}
					<form method="POST" action="?/config" use:enhance class="sched">
						<label class="sys-field">Daily run<input class="sys-input" name="runAt" value={data.config.runAt} pattern="[0-2][0-9]:[0-5][0-9]" required aria-describedby="runat-h" /></label>
						<span id="runat-h" class="sys-tiny" style="margin-top: -6px">HH:MM in gacha-dailies' time zone — after the daily reset</span>
						<label class="sys-field">Force-off timeout
							<select class="sys-select" name="timeoutMin" value={String(timeout)}>{#each [30, 45, 60, 90, 120] as m (m)}<option value={String(m)}>{m} minutes</option>{/each}</select>
						</label>
						<label class="sys-check"><input type="checkbox" name="targets" checked={data.prefs.targets} /><span><div class="t">Set stamina targets from my goals</div><div class="h">Uses the farming plan where a tool's settings allow it</div></span></label>
						<label class="sys-check"><input type="checkbox" name="guard" checked={data.prefs.guard} /><span><div class="t">Pause for maintenance, then update and run</div><div class="h">From official maintenance and version notices</div></span></label>
						<label class="sys-check"><input type="checkbox" name="inventory" checked={data.prefs.inventory} /><span><div class="t">Capture inventory screenshots (experiment)</div><div class="h">OCR proposes material counts on the Goals page for you to confirm</div></span></label>
						<button class="sys-btn primary wide">Save to gacha-dailies</button>
					</form>
				{:else}<p class="sys-note">Available while gacha-dailies is answering.</p>{/if}
			</section>

			<section aria-labelledby="wd" class="sys-card">
				<h2 id="wd" class="sys-h2">Who does what</h2>
				<p style="margin: 0; font-size: 14px; line-height: 1.5; color: #C9CEDA">The planner handles HoYoLAB check-in, codes, Mimo and stamina alerts, and keeps your HoYoLAB sign-in. gacha-dailies only runs the VM and the in-game tools, and holds no HoYoLAB cookies.</p>
				<p class="sys-tiny" style="margin: 0; line-height: 1.4">In-game automation tools break the games' terms of service. Anti-VM settings can stop working after an anti-cheat update; runs then fail and alert you.</p>
			</section>
		</div>
	</div>
{/if}

<style>
	.vmstats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; border-top: 1px solid #1f232c; padding-top: 12px; }
	.vmstats div { display: flex; flex-direction: column; }
	.vmstats b { font: 700 20px 'Space Grotesk', sans-serif; }
	.vmstats span { font-size: 12px; color: #9aa1af; }
	.step { background: #1a1e27; border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
	.game { display: flex; gap: 14px; align-items: flex-start; flex-wrap: wrap; padding: 14px 0; border-top: 1px solid #1f232c; }
	.box { width: 20px; height: 20px; margin-top: 2px; accent-color: #8ec5ff; }
	.tasks { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 6px 0; }
	.tasks input { accent-color: #8ec5ff; }
	.res { display: flex; flex-direction: column; gap: 4px; align-items: flex-start; min-width: 140px; }
	.shot { width: 100%; height: 150px; object-fit: contain; border-radius: 10px; background: repeating-linear-gradient(135deg, #161a22 0 12px, #1a1e27 12px 24px); }
	.shot.empty { display: grid; place-items: center; color: #9aa1af; font-size: 13px; }
	.sched { display: flex; flex-direction: column; gap: 12px; }
	code { font-size: 12px; }
</style>
