<!-- Settings: data sources with "sync now", beta data, automation, income sources, calendar link, profiles. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	const CHANNEL_LABEL = { discord: 'Discord', email: 'Email', push: 'Push', mqtt: 'Home Assistant' } as const;
	let pushState = $state('');
	/** Subscribes this browser to push alerts and saves the subscription for the active profile. */
	async function enablePush() {
		try {
			if (!data.vapidPublicKey) throw new Error('VAPID_PUBLIC_KEY is not set on the server');
			const reg = await navigator.serviceWorker.ready;
			const key = Uint8Array.from(atob(data.vapidPublicKey.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
			const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
			await fetch('/api/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sub) });
			pushState = 'This browser will get push alerts.';
			invalidateAll();
		} catch (e) {
			pushState = `Push not enabled: ${e instanceof Error ? e.message : e}`;
		}
	}
	let busy = $state('');
	async function sync(job: string) {
		busy = job;
		await fetch(`/api/sync/${job}`, { method: 'POST' });
		setTimeout(() => {
			busy = '';
			invalidateAll();
		}, 3000);
	}
	const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
	const JOBS = ['news', 'codes', 'meta', 'static', 'catalog', 'notes', 'roster', 'endgame', 'checkin', 'engine'];
</script>

<svelte:head><title>Settings · Gacha Planner</title></svelte:head>

<main id="main" class="wrap">
	<div class="row"><a class="link" href="/">← All games</a><span class="grow"></span><span class="small muted">Signed in as {data.user?.name}</span>{#if data.user?.role === 'admin'}<a class="link" href="/admin">Admin</a>{/if}<form method="POST" action="/logout"><button class="btn-ghost btn">Sign out</button></form></div>
	<h1 class="display">Settings</h1>

	<section class="card pad">
		<h2 class="display h2">Data sources</h2>
		<table>
			<thead><tr><th scope="col">Source</th><th scope="col">Status</th><th scope="col">Last good</th><th scope="col">Last problem</th></tr></thead>
			<tbody>
				{#each data.sources as s (s.source)}
					<tr><td>{s.source}</td><td><span class="tag" style="color:{s.status === 'ok' ? 'var(--good)' : 'var(--warn)'}">{s.status}</span></td><td class="mono">{when(s.lastOk)}</td><td class="small">{s.lastError ? `${when(s.lastErrorAt)} · ${s.lastError.slice(0, 140)}` : ''}</td></tr>
				{:else}<tr><td colspan="4" class="muted">Nothing has synced yet. Start the worker, or press a sync button below.</td></tr>{/each}
			</tbody>
		</table>
		<h3 class="label">Jobs</h3>
		<div class="jobs">
			{#each JOBS as j (j)}
				{@const last = data.jobs.find((x) => x.name === j)}
				<div class="card-2 job"><b>{j}</b><span class="small muted">{last ? `${last.status} · ${when(last.finishedAt)}` : 'never run'}</span><button class="btn-ghost btn" disabled={busy === j} onclick={() => sync(j)}>{busy === j ? 'Started…' : 'Sync now'}</button></div>
			{/each}
		</div>
	</section>

	<div class="grid">
		<section class="card pad">
			<h2 class="display h2">Options</h2>
			{#each [['beta', 'Beta data', 'Show next-version data marked BETA (may change).', data.settings.beta], ['autoRedeem', 'Auto-redeem codes', 'Redeem new codes on your linked accounts.', data.settings.autoRedeem], ['mimo', 'HoYoLAB Mimo', 'Finish and claim Mimo tasks that need no in-game action.', data.settings.mimo]] as const as [key, label, hint, on] (key)}
				<form method="POST" action="?/toggle" use:enhance class="opt"><input type="hidden" name="key" value={key} /><button class="chip" aria-pressed={on}>{on ? 'On' : 'Off'}</button><div><b>{label}</b><p class="small muted">{hint}</p></div></form>
			{/each}
		</section>
		<section class="card pad">
			<h2 class="display h2">Income counted in plans</h2>
			{#each data.recurring as r (r.id)}
				<form method="POST" action="?/income" use:enhance class="opt"><input type="hidden" name="id" value={r.id} /><button class="chip" aria-pressed={data.settings.income.includes(r.id)}>{data.settings.income.includes(r.id) ? 'On' : 'Off'}</button><div><b>{r.label}</b><p class="small muted">{r.polychrome ? `${r.polychrome} Polychrome` : ''}{r.tapes ? `${r.tapes} tapes` : ''} per {r.every} · estimate · {r.note}</p></div></form>
			{/each}
		</section>
	</div>

	<section class="card pad">
		<h2 class="display h2">Alerts</h2>
		<table>
			<thead><tr><th scope="col">Alert</th>{#each Object.entries(CHANNEL_LABEL) as [, label] (label)}<th scope="col">{label}</th>{/each}</tr></thead>
			<tbody>
				{#each data.alerts as a (a.type)}
					<tr>
						<td>{a.label}</td>
						{#each Object.keys(CHANNEL_LABEL) as ch (ch)}
							<td><form method="POST" action="?/alertRule" use:enhance><input type="hidden" name="type" value={a.type} /><input type="hidden" name="channel" value={ch} /><button class="chip" aria-pressed={a.channels.includes(ch as never)} aria-label="{a.label} by {ch}">{a.channels.includes(ch as never) ? 'On' : 'Off'}</button></form></td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
		<form method="POST" action="?/channels" use:enhance class="channels">
			<label>Discord webhook <input class="input" name="discordWebhook" type="url" placeholder={data.channels.discord ? 'Set (leave blank to keep, "-" to remove)' : 'https://discord.com/api/webhooks/…'} /></label>
			{#if data.user?.role === 'admin'}<label>Admin alerts webhook (optional) <input class="input" name="adminDiscordWebhook" type="url" placeholder={data.channels.adminDiscord ? 'Set (leave blank to keep, "-" to remove)' : 'Defaults to the webhook above'} /></label>{/if}
			<label>Email <input class="input" name="email" type="email" value={data.channels.email} /></label>
			<label class="row"><input type="checkbox" name="mqtt" checked={data.channels.mqtt} /> Publish to Home Assistant (MQTT)</label>
			<button class="btn">Save channels</button>
		</form>
		{#if form && 'error' in form && form.error}<p class="err">{form.error}</p>{/if}
		<div class="row">
			<button class="btn-ghost btn" onclick={enablePush}>Enable browser notifications</button>
			<span class="small muted">{pushState || `${data.pushCount} browser${data.pushCount === 1 ? '' : 's'} subscribed`}</span>
			<form method="POST" action="?/testAlert" use:enhance><button class="btn-ghost btn">Send test alert</button></form>
			{#if form && 'tested' in form}<span class="small">{!form.tested ? 'The worker is not reachable.' : form.tested.length ? `Sent via ${form.tested.join(', ')}` : 'No channel is set up yet.'}</span>{/if}
		</div>
	</section>

	<div class="grid">
		<section class="card pad">
			<h2 class="display h2">Calendar link</h2>
			{#if data.settings.icalToken}<input class="input mono" readonly value="/api/ical/{data.settings.icalToken}.ics" aria-label="Calendar path" />{/if}
			<form method="POST" action="?/ical" use:enhance><button class="btn">{data.settings.icalToken ? 'Make a new link (the old one stops working)' : 'Create calendar link'}</button></form>
		</section>
		<section class="card pad">
			<h2 class="display h2">Profiles</h2>
			{#each data.profiles as p (p.id)}
				<form method="POST" action="?/rename" use:enhance class="row"><input type="hidden" name="id" value={p.id} /><input class="input grow" name="name" value={p.name} aria-label="Profile name" /><button class="btn-ghost btn">Rename</button></form>
			{/each}
			<form method="POST" action="?/addProfile" use:enhance class="row"><input class="input grow" name="name" placeholder="New profile name" aria-label="New profile name" /><button class="btn">Add</button></form>
		</section>
		{#if data.ai}
			<section class="card pad">
				<h2 class="display h2">AI assist</h2>
				<p class="small muted">Proposes team rules for you to approve, explains team scores, answers questions about your roster and summarises patches. Scores and odds never come from the model. {#if data.ai.off}<b>Off now: {data.ai.off}.</b>{:else}<b class="ok">On.</b>{/if}</p>
				<form method="POST" action="?/ai" use:enhance class="aiform">
					<label>Provider <select class="input" name="provider" value={data.ai.config.provider}><option value="off">Off</option><option value="claude">Claude (needs ANTHROPIC_API_KEY{data.ai.hasKey ? ', set' : ', not set'})</option><option value="ollama">Ollama (local)</option></select></label>
					<label>Claude model for summaries and rules <input class="input" name="claudeSmall" value={data.ai.config.claudeSmall} /></label>
					<label>Claude model for "Ask your roster" <input class="input" name="claudeLarge" value={data.ai.config.claudeLarge} /></label>
					<label>Ollama model (tool-capable) <input class="input" name="ollamaModel" value={data.ai.config.ollamaModel} /></label>
					<label>Ollama URL <input class="input" name="ollamaUrl" value={data.ai.config.ollamaUrl} placeholder={data.ai.envOllama || 'http://192.168.1.20:11434'} /></label>
					<label>Monthly token budget (0 = no limit) <input class="input" name="monthlyTokens" type="number" min="0" step="100000" value={data.ai.config.monthlyTokens} /></label>
					<button class="btn">Save</button>
				</form>
				<p class="small muted">This month: {(data.ai.usage.input + data.ai.usage.output).toLocaleString()} tokens in {data.ai.usage.calls} calls{data.ai.config.monthlyTokens ? ` of ${data.ai.config.monthlyTokens.toLocaleString()}` : ''}. Model ids are listed at <a class="link" href="https://docs.claude.com/en/docs/about-claude/models" rel="noreferrer" target="_blank">docs.claude.com</a>.</p>
			</section>
		{/if}
		{#if data.user?.role === 'admin'}
			<section class="card pad">
				<h2 class="display h2">Users</h2>
				{#each data.users as u (u.id)}
					<form method="POST" action="?/setRole" use:enhance class="row"><input type="hidden" name="id" value={u.id} /><span class="grow">{u.name}</span><select class="input" name="role" value={u.role} disabled={u.id === data.user.id} onchange={(e) => (e.currentTarget as HTMLSelectElement).form?.requestSubmit()} aria-label="Role for {u.name}"><option value="member">Member</option><option value="admin">Admin</option></select></form>
				{/each}
				<form method="POST" action="?/addUser" use:enhance class="row">
					<input class="input grow" name="name" placeholder="Name" aria-label="New user's name" required />
					<input class="input grow" name="password" type="password" placeholder="Password (10+ characters)" aria-label="New user's password" minlength="10" required autocomplete="new-password" />
					<label class="row small"><input type="checkbox" name="admin" /> Admin</label>
					<button class="btn">Add user</button>
				</form>
			</section>
		{/if}
	</div>
</main>

<style>
	.wrap { max-width: 1100px; margin: 0 auto; padding: 24px 20px 60px; display: flex; flex-direction: column; gap: 12px; }
	h1 { font-size: 2.6rem; margin: 0; }
	.pad { padding: 16px; display: flex; flex-direction: column; gap: 8px; }
	.h2 { font-size: 1.3rem; margin: 0; }
	table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
	th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
	th { color: var(--muted); font-weight: 600; }
	.jobs { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }
	.job { display: flex; flex-direction: column; gap: 4px; padding: 10px; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); gap: 12px; }
	.opt { display: flex; gap: 10px; align-items: flex-start; }
	.opt p { margin: 2px 0 0; }
	.row { display: flex; gap: 8px; align-items: center; }
	.grow { flex: 1; }
	.muted { color: var(--muted); }
	.small { font-size: 0.8rem; }
	.channels { display: grid; grid-template-columns: 2fr 1fr auto auto; gap: 8px; align-items: end; }
	.channels label { display: flex; flex-direction: column; gap: 4px; font-size: 0.8rem; }
	@media (max-width: 800px) { .channels { grid-template-columns: 1fr; } }
	.err { color: var(--bad); }
	.ok { color: var(--good); }
	.aiform { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; align-items: end; }
	.aiform label { display: flex; flex-direction: column; gap: 4px; font-size: 0.8rem; }
	@media (max-width: 800px) { .aiform { grid-template-columns: 1fr; } }
</style>
