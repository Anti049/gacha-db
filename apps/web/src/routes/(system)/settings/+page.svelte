<!--
  Settings & data, laid out as the mockup (Settings.dc.html): data sources and alerts on the left;
  automation and integrations, profiles and the calendar feed on the right. Admins also get users and the
  AI assist details. Every checkbox saves on change.
-->
<script lang="ts">
	import { stay } from '#lib/ui/stay.ts';
	import ThisDevice from '#lib/native/ThisDevice.svelte';
	import { invalidateAll } from '$app/navigation';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();

	const ago = (iso: string | null) => {
		if (!iso) return '—';
		const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
		return m < 60 ? `${m}m ago` : m < 48 * 60 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
	};
	const submit = (e: Event) => (e.currentTarget as HTMLInputElement).form?.requestSubmit();
	const userAlerts = $derived(data.alerts.filter((a) => !a.type.startsWith('admin.')));
	const adminAlerts = $derived(data.alerts.filter((a) => a.type.startsWith('admin.')));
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
	let editChannels = $state(false);
	let addingProfile = $state(false);
	let copied = $state(false);
</script>

<svelte:head><title>Settings &amp; data · Gacha Planner</title></svelte:head>

<header>
	<div class="sys-eyebrow">Profile: {data.profiles.find((p) => p.id === data.profileId)?.name ?? ''}{data.user ? ` · signed in as ${data.user.name}` : ''} · <form method="POST" action="/logout" class="inline"><button class="linkbtn">Sign out</button></form></div>
	<h1 class="sys-h1">Settings &amp; data</h1>
</header>
{#if form && 'error' in form && form.error}<p class="sys-bad" role="alert">{form.error}</p>{/if}

<div class="sys-cols">
	<div class="sys-col-main">
		<section aria-labelledby="ds" class="sys-card">
			<div class="sys-h2-row">
				<h2 id="ds" class="sys-h2">Data sources</h2>
				<form method="POST" action="?/syncAll" use:stay class="sys-row"><span class="sys-small">Syncs on each source's schedule · </span><button class="sys-btn">Sync now</button></form>
			</div>
			<table class="sys-table">
				<thead><tr><th scope="col">Source</th><th scope="col">Used for</th><th scope="col">Last success</th><th scope="col">Status</th></tr></thead>
				<tbody>
					{#each data.sources as s (s.id)}
						<tr><td class="sys-strong">{s.name}</td><td class="sys-muted">{s.usedFor}</td><td>{ago(s.lastOk)}</td><td class={`sys-${s.tone}`}>{s.text}</td></tr>
					{/each}
					<tr><td class="sys-strong">Prydwen direct</td><td class="sys-muted">Tiers</td><td>—</td><td class="sys-bad">Blocked · using zzz-build</td></tr>
					<tr><td class="sys-strong">HoYoLAB account</td><td class="sys-muted">Roster, Battery, endgame scores</td><td>{ago(data.account.lastOk)}</td><td class={data.account.linked ? (data.account.error ? 'sys-bad' : 'sys-ok') : 'sys-muted'}>{data.account.linked ? (data.account.error ? 'Failing' : 'OK') : 'Not linked'}</td></tr>
				</tbody>
			</table>
			<!-- Phase 13.2: the install's own health, beside the sources'. -->
			<p class="sys-small ops">
				Database {data.ops.db} · last backup {data.ops.lastBackup ? ago(data.ops.lastBackup) : 'none yet'} ·
				{#if data.workerProblems.length}<span class="sys-bad">{data.workerProblems.join(' · ')}</span>{:else}<span class="sys-ok">Worker OK</span>{/if}
			</p>
			<form method="POST" action="?/toggle" use:stay>
				<input type="hidden" name="key" value="beta" />
				<label class="sys-check"><input type="checkbox" checked={data.settings.beta} onchange={submit} style="accent-color: #F5B971" /><span><div class="t">Use beta data</div><div class="h">Adds unreleased kits from beta builds, labelled “Beta” everywhere they appear.</div></span></label>
			</form>
			{#if data.settings.beta}<p class="sys-warn sys-note" style="color: #F5B971">Beta on — beta sources sync on their next run.</p>{/if}
		</section>

		<section aria-labelledby="al" class="sys-card">
			<h2 id="al" class="sys-h2">Alerts</h2>
			<div class="sys-row">
				<button type="button" class="chip {data.channels.discord ? 'on' : ''}" onclick={() => (editChannels = !editChannels)} aria-expanded={editChannels}>Discord webhook · {data.channels.discord ? 'connected' : 'not set'}</button>
				<button type="button" class="chip {data.channels.email ? 'on' : ''}" onclick={() => (editChannels = !editChannels)} aria-expanded={editChannels}>Email (SMTP) · {data.channels.email ? 'connected' : 'not set'}</button>
				<form method="POST" action="?/testAlert" use:stay><button class="sys-btn">Send test</button></form>
				{#if form && 'tested' in form}<span class="sys-small">{form.tested?.length ? `Sent on ${form.tested.join(', ')}` : 'Nothing sent: set a channel first'}</span>{/if}
			</div>
			{#if editChannels}
				<form method="POST" action="?/channels" use:stay class="channels" onsubmit={() => (editChannels = false)}>
					<label class="sys-field">Discord webhook<input class="sys-input" name="discordWebhook" type="url" placeholder={data.channels.discord ? 'Set (leave blank to keep, "-" to remove)' : 'https://discord.com/api/webhooks/…'} /></label>
					{#if data.user?.role === 'admin'}<label class="sys-field">Admin alerts webhook (optional)<input class="sys-input" name="adminDiscordWebhook" type="url" placeholder={data.channels.adminDiscord ? 'Set (leave blank to keep, "-" to remove)' : 'Defaults to the webhook above'} /></label>{/if}
					<label class="sys-field">Email<input class="sys-input" name="email" type="email" value={data.channels.email} placeholder="you@example.com" /></label>
					<input type="hidden" name="mqtt" value={data.channels.mqtt ? 'on' : ''} />
					<div class="sys-row"><button class="sys-btn primary">Save channels</button><button type="button" class="sys-btn" onclick={() => (editChannels = false)}>Cancel</button></div>
				</form>
			{/if}
			{#each userAlerts as a (a.type)}
				<form method="POST" action="?/alertToggle" use:stay>
					<input type="hidden" name="type" value={a.type} />
					<label class="sys-check"><input type="checkbox" checked={a.enabled} onchange={submit} /><span class="grow"><div class="t">{a.label}</div>{#if a.hint}<div class="h">{a.hint}</div>{/if}</span>{#if a.enabled}<span class="sys-tiny">{a.channels.map((c) => CHANNEL_LABEL[c]).join(' · ')}</span>{/if}</label>
				</form>
			{/each}
			{#if adminAlerts.length}
				<div class="admin-head"><strong>Admin alerts</strong> <span class="sys-tiny">· sent to admins only · <a class="u" href="/admin">Admin inbox</a></span></div>
				{#each adminAlerts as a (a.type)}
					<form method="POST" action="?/alertToggle" use:stay>
						<input type="hidden" name="type" value={a.type} />
						<label class="sys-check"><input type="checkbox" checked={a.enabled} onchange={submit} /><span class="grow"><div class="t">{a.label}</div>{#if a.hint}<div class="h">{a.hint}</div>{/if}</span>{#if a.enabled}<span class="sys-tiny">{a.channels.map((c) => CHANNEL_LABEL[c]).join(' · ')}</span>{/if}</label>
					</form>
				{/each}
			{/if}
			<details class="perchannel">
				<summary class="sys-small">Choose channels per alert</summary>
				<table class="sys-table">
					<thead><tr><th scope="col">Alert</th>{#each Object.values(CHANNEL_LABEL) as l (l)}<th scope="col">{l}</th>{/each}</tr></thead>
					<tbody>
						{#each data.alerts as a (a.type)}
							<tr>
								<td>{a.label}</td>
								{#each Object.keys(CHANNEL_LABEL) as c (c)}
									<td><form method="POST" action="?/alertRule" use:stay><input type="hidden" name="type" value={a.type} /><input type="hidden" name="channel" value={c} /><input type="checkbox" aria-label="{a.label} by {c}" checked={a.enabled && a.channels.includes(c as never)} onchange={submit} style="accent-color: #8EC5FF; width: 18px; height: 18px" /></form></td>
								{/each}
							</tr>
						{/each}
					</tbody>
				</table>
			</details>
		</section>
	</div>

	<div class="sys-col-side">
		<section aria-labelledby="au" class="sys-card">
			<h2 id="au" class="sys-h2">Automation &amp; integrations</h2>
			{#if data.ai}
				<form method="POST" action="?/ai" use:stay>
					<label class="sys-field">AI assist (rule proposals, summaries, Ask your roster)
						<select class="sys-select" name="provider" value={data.ai.config.provider} onchange={submit}>
							<option value="claude">Claude API — key {data.ai.hasKey ? 'set' : 'not set'}</option>
							<option value="ollama">Local model via Ollama</option>
							<option value="off">Off</option>
						</select>
					</label>
					{#each ['claudeSmall', 'claudeLarge', 'ollamaModel', 'ollamaUrl', 'monthlyTokens'] as k (k)}<input type="hidden" name={k} value={data.ai.config[k as keyof typeof data.ai.config]} />{/each}
				</form>
				<details class="sys-small">
					<summary>AI models and budget · {(data.ai.usage.input + data.ai.usage.output).toLocaleString()} tokens this month{data.ai.off ? ` · ${data.ai.off}` : ''}</summary>
					<form method="POST" action="?/ai" use:stay class="aiform">
						<input type="hidden" name="provider" value={data.ai.config.provider} />
						<label class="sys-field">Claude model for summaries and rules<input class="sys-input" name="claudeSmall" value={data.ai.config.claudeSmall} /></label>
						<label class="sys-field">Claude model for “Ask your roster”<input class="sys-input" name="claudeLarge" value={data.ai.config.claudeLarge} /></label>
						<label class="sys-field">Ollama model (tool-capable)<input class="sys-input" name="ollamaModel" value={data.ai.config.ollamaModel} /></label>
						<label class="sys-field">Ollama URL<input class="sys-input" name="ollamaUrl" value={data.ai.config.ollamaUrl} placeholder={data.ai.envOllama || 'http://192.168.1.20:11434'} /></label>
						<label class="sys-field">Monthly token budget (0 = no limit)<input class="sys-input" name="monthlyTokens" type="number" min="0" step="100000" value={data.ai.config.monthlyTokens} /></label>
						<button class="sys-btn">Save AI settings</button>
					</form>
				</details>
			{/if}
			<form method="POST" action="?/toggle" use:stay>
				<input type="hidden" name="key" value="checkin" />
				<label class="sys-field">Daily check-in time
					<select class="sys-select" value={data.settings.checkin ? 'reset' : 'off'} onchange={(e) => (e.currentTarget as HTMLSelectElement).form?.requestSubmit()}>
						<option value="reset">Right after the daily reset</option>
						<option value="off">Off</option>
					</select>
				</label>
			</form>
			{#each [['checkin', 'Check in: Zenless Zone Zero', 'Other games are checked in when their adapters arrive', data.settings.checkin], ['autoRedeem', 'Auto-redeem codes', 'Uses your HoYoLAB session', data.settings.autoRedeem], ['mimo', 'Traveling Mimo', 'Finish tasks and claim points; buy only allowed items', data.settings.mimo], ['digest', 'Weekly digest', 'Sundays 18:00 by email', data.settings.digest]] as const as [key, title, hint, on] (key)}
				<form method="POST" action="?/toggle" use:stay>
					<input type="hidden" name="key" value={key} />
					<label class="sys-check"><input type="checkbox" checked={on} onchange={submit} /><span><div class="t">{title}</div><div class="h">{hint}</div></span></label>
				</form>
			{/each}
			<label class="sys-check"><input type="checkbox" checked={data.pushCount > 0} onchange={(e) => { if ((e.currentTarget as HTMLInputElement).checked) enablePush(); }} /><span><div class="t">Browser push</div><div class="h">{pushState || (data.pushCount ? `${data.pushCount} browser${data.pushCount === 1 ? '' : 's'} subscribed` : 'Install the app on your phone to receive push alerts')}</div></span></label>
			<form method="POST" action="?/toggle" use:stay>
				<input type="hidden" name="key" value="mqtt" />
				<label class="sys-check"><input type="checkbox" checked={data.channels.mqtt} onchange={submit} /><span><div class="t">Home Assistant / MQTT</div><div class="h">Publishes Battery, check-in, membership and banner countdown sensors</div></span></label>
			</form>
			<div class="sys-row">
				<a class="sys-btn" href="/api/backup" download>Export backup (JSON)</a>
				<form method="POST" action="?/importBackup" enctype="multipart/form-data" use:stay>
					<label class="sys-btn" style="cursor: pointer">Import backup<input type="file" name="file" accept="application/json,.json" hidden onchange={submit} /></label>
				</form>
			</div>
			{#if form && 'imported' in form}<p class="sys-note sys-ok">Backup restored: {Object.entries(form.imported ?? {}).map(([k, n]) => `${n} ${k}`).join(', ')}.</p>{/if}
		</section>

		<section aria-labelledby="pr" class="sys-card">
			<h2 id="pr" class="sys-h2">Profiles</h2>
			{#each data.profileInfo as p (p.id)}
				<div class="sys-line" style="padding: 12px 0">
					<span><strong>{p.name}</strong> · {p.desc}</span>
					{#if p.id === data.profileId}<span class="sys-ok">Active</span>{:else}<form method="POST" action="?/switchProfile" use:stay><input type="hidden" name="id" value={p.id} /><button class="linkbtn">Switch</button></form>{/if}
				</div>
			{/each}
			{#if addingProfile}
				<form method="POST" action="?/addProfile" use:stay class="sys-row" onsubmit={() => (addingProfile = false)}><input class="sys-input" style="flex: 1; width: auto" name="name" placeholder="Profile name" aria-label="New profile name" required /><button class="sys-btn primary">Add</button></form>
			{:else}
				<button type="button" class="sys-btn wide" onclick={() => (addingProfile = true)}>+ Add profile</button>
			{/if}
		</section>

		<ThisDevice />

		<section aria-labelledby="dv" class="sys-card">
			<h2 id="dv" class="sys-h2">Devices</h2>
			<p class="sys-note">The desktop and mobile apps you signed in with. Removing one signs it out of the server; its offline copy stays on that device.</p>
			{#each data.devices as d (d.id)}
				<div class="sys-line" style="padding: 12px 0">
					<span><strong>{d.name}</strong> · {d.platform}<span class="sys-small" style="display: block">{d.lastSeenAt ? `Last seen ${new Date(d.lastSeenAt).toLocaleString()}` : `Added ${new Date(d.createdAt).toLocaleDateString()}`}</span></span>
					<form method="POST" action="?/removeDevice" use:stay><input type="hidden" name="id" value={d.id} /><button class="linkbtn" aria-label="Remove {d.name}">Remove</button></form>
				</div>
			{:else}<p class="sys-small">No apps yet.</p>{/each}
			{#if form && 'pair' in form && form.pair}
				<div class="pair">
					<!-- The QR code is an SVG made on the server from the pairing link; it holds nothing else. -->
					<div class="qr" aria-label="Pairing QR code">{@html form.pair.svg}</div>
					<p class="sys-note">Scan it with the Gacha Planner app on your phone. Single use, valid until {new Date(form.pair.expiresAt).toLocaleTimeString()}.</p>
				</div>
			{:else}
				<form method="POST" action="?/pair" use:stay><button class="sys-btn wide">Pair a phone</button></form>
			{/if}
		</section>

		<section aria-labelledby="ic" class="sys-card">
			<h2 id="ic" class="sys-h2">Calendar feed</h2>
			{#if data.icalUrl}
				<label class="sys-field">iCal address (all games)<input class="sys-input mono" readonly value={data.icalUrl} onfocus={(e) => (e.currentTarget as HTMLInputElement).select()} /></label>
				<button type="button" class="sys-btn primary wide" onclick={() => { navigator.clipboard.writeText(data.icalUrl ?? ''); copied = true; }}>{copied ? 'Copied' : 'Copy feed link'}</button>
			{:else}
				<p class="sys-note">Subscribe to banners and events from any calendar app.</p>
				<form method="POST" action="?/ical" use:stay><button class="sys-btn primary wide">Create feed link</button></form>
			{/if}
		</section>

		{#if data.user?.role === 'admin'}
			<section aria-labelledby="us" class="sys-card">
				<h2 id="us" class="sys-h2">Users</h2>
				{#each data.users as u (u.id)}
					<form method="POST" action="?/setRole" use:stay class="sys-line" style="align-items: center">
						<input type="hidden" name="id" value={u.id} /><span>{u.name}</span>
						<select class="sys-select" name="role" value={u.role} disabled={u.id === data.user.id} onchange={(e) => (e.currentTarget as HTMLSelectElement).form?.requestSubmit()} aria-label="Role for {u.name}"><option value="member">Member</option><option value="admin">Admin</option></select>
					</form>
				{/each}
				<form method="POST" action="?/addUser" use:stay class="adduser">
					<input class="sys-input" name="name" placeholder="Name" aria-label="New user's name" required />
					<input class="sys-input" name="password" type="password" placeholder="Password (10+ characters)" aria-label="New user's password" minlength="10" required autocomplete="new-password" />
					<label class="sys-row sys-small"><input type="checkbox" name="admin" style="accent-color: #8EC5FF" /> Admin</label>
					<button class="sys-btn">Add user</button>
				</form>
			</section>
		{/if}
	</div>
</div>

<style>
	.ops { margin: 10px 0 4px; }
	.inline { display: inline; }
	.linkbtn { background: none; border: 0; padding: 0; color: #c9ceda; font: inherit; cursor: pointer; text-decoration: underline; }
	.linkbtn:hover { color: #fff; }
	.chip { padding: 6px 12px; border-radius: 99px; background: #1a1e27; color: #9aa1af; border: 0; font: 500 13px 'Inter Variable', Inter, sans-serif; cursor: pointer; }
	.chip.on { background: #15291f; color: #7ee2a8; }
	.channels { display: flex; flex-direction: column; gap: 10px; padding: 12px; border: 1px solid #1f232c; border-radius: 10px; }
	.grow { flex: 1; }
	.admin-head { padding: 16px 0 4px; font-size: 15px; }
	.admin-head strong { font-family: 'Space Grotesk', sans-serif; }
	.perchannel { border-top: 1px solid #1f232c; padding-top: 8px; }
	.perchannel summary { cursor: pointer; }
	.aiform { display: flex; flex-direction: column; gap: 10px; margin-top: 10px; }
	.mono { font: 13px 'JetBrains Mono Variable', monospace; }
	.adduser { display: flex; flex-direction: column; gap: 8px; }
	.pair { display: flex; gap: 14px; align-items: center; margin-top: 10px; }
	.qr { width: 160px; height: 160px; flex: none; background: #fff; padding: 6px; }
	.qr :global(svg) { width: 100%; height: 100%; }
</style>
