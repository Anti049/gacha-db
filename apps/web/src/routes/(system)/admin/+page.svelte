<!--
  Admin & data fixes, as the mockup (Admin.dc.html): four counts, failing sources with Retry, data gaps that
  open the matching form pre-filled, recent manual changes; game data shortcuts and where admin alerts go.
-->
<script lang="ts">
	import { stay } from '#lib/ui/stay.ts';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	let game = $state('zzz');
	const when = (iso: string | null) => {
		if (!iso) return '—';
		const d = new Date(iso);
		const today = new Date().toDateString() === d.toDateString();
		const yesterday = new Date(Date.now() - 86_400_000).toDateString() === d.toDateString();
		return today ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : yesterday ? 'Yesterday' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
	};
	const ago = (iso: string | null) => {
		if (!iso) return 'never';
		const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
		return m < 60 ? `${m}m ago` : m < 48 * 60 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
	};
	/** An audit action → the pill shown in "Type". */
	const TYPE: Record<string, [string, string]> = {
		'manual.fallback': ['Fallback', 'manual'],
		'manual.override': ['Override', 'manual'],
		'manual.import.fallback': ['Bulk paste', 'manual'],
		'manual.import.override': ['Bulk paste', 'manual'],
		'manual.cleared': ['Cleared', ''],
		'manual.superseded': ['Superseded', 'ok'],
		upload: ['Upload', 'manual'],
		'rule.approved': ['Rule approved', 'ok'],
		'rule.rejected': ['Rule rejected', ''],
		'rule.undo': ['Rule undone', ''],
		'rules.import': ['Synergy list', 'manual'],
	};
	const KIND: Record<string, string> = { characters: 'Character', weapons: 'W-Engine', banners: 'Banner', events: 'Event', catalog: 'Item', rules: 'Rule', assets: 'Image' };
	const change = (after: unknown) => {
		if (!after || typeof after !== 'object') return '—';
		const a = after as Record<string, unknown>;
		if (typeof a.count === 'number') return `${a.count} records`;
		return Object.entries(a)
			.filter(([k]) => k !== 'id' && k !== 'kind')
			.slice(0, 3)
			.map(([k, v]) => `${k} = ${Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
			.join(' · ');
	};
	const EDIT_KINDS = [
		['characters', 'Characters'],
		['weapons', 'W-Engines'],
		['bangboo', 'Bangboo'],
		['banners', 'Banners'],
		['events', 'Events'],
		['materials', 'Materials'],
	] as const;
</script>

<svelte:head><title>Admin &amp; data fixes · Gacha Planner</title></svelte:head>

<header>
	<div class="sys-eyebrow">Admin · {data.user?.name}</div>
	<h1 class="sys-h1">Admin &amp; data fixes</h1>
</header>

<div class="sys-stats">
	<div class="sys-stat"><b style="color: #FF8A8A">{data.counts.failing}</b><span>source{data.counts.failing === 1 ? '' : 's'} failing</span></div>
	<div class="sys-stat"><b style="color: #F5B971">{data.counts.gaps}</b><span>data gap{data.counts.gaps === 1 ? '' : 's'} need a fallback</span></div>
	<div class="sys-stat"><b style="color: #C49BFF">{data.counts.manual}</b><span>manual value{data.counts.manual === 1 ? '' : 's'} in use</span></div>
	<div class="sys-stat"><b>{data.counts.healthy}</b><span>sources healthy</span></div>
</div>

<div class="sys-cols">
	<div class="sys-col-main">
		<section aria-labelledby="fs" class="sys-card">
			<div class="sys-h2-row"><h2 id="fs" class="sys-h2">Failing sources</h2><a class="u sys-small" href="/settings">All sources →</a></div>
			{#each data.failing as s (s.source)}
				<div class="block">
					<div class="sys-h2-row"><strong>{s.name}</strong><span class="pill bad">Failing · {s.failures} run{s.failures === 1 ? '' : 's'}</span></div>
					<div class="sys-small" style="color: #C9CEDA">{s.error ? s.error.slice(0, 120) : 'Unknown error'}{s.errorAt ? ` since ${when(s.errorAt)}` : ''} · last success {ago(s.lastOk)} · {s.feeds} may go stale</div>
					<div class="sys-row">
						{#if s.job}<form method="POST" action="?/retry" use:stay><input type="hidden" name="job" value={s.job} /><button class="sys-btn">Retry now</button></form>{/if}
						<a class="sys-btn" href="/settings">Source settings</a>
					</div>
				</div>
			{/each}
			{#each data.recovered as r (r.source)}
				<div class="block">
					<div class="sys-h2-row"><strong>{r.name}</strong><span class="pill ok">Recovered</span></div>
					<div class="sys-small" style="color: #C9CEDA">Synced again at {when(r.at)}. Fallbacks it now has values for retire on their own.</div>
				</div>
			{/each}
			{#if !data.failing.length && !data.recovered.length}<p class="sys-note">Every source is working.</p>{/if}
		</section>

		<section aria-labelledby="dg" class="sys-card">
			<h2 id="dg" class="sys-h2">Data gaps</h2>
			<p class="sys-note">Checked hourly. Each opens the matching form with what is already known filled in.</p>
			{#each data.gaps as g (g.key)}
				<div class="gap">
					<div style="flex: 1; min-width: 0">
						<div class="sys-strong">{g.game} · {g.reason} <span class="pill warn" style="margin-left: 6px">{g.kindLabel}</span></div>
						<div class="sys-small" style="margin-top: 3px">detected {ago(g.detectedAt)}</div>
					</div>
					{#if g.fix}<a class="sys-btn primary" href={g.fix}>{g.button}</a>{/if}
				</div>
			{:else}
				<p class="sys-note">Nothing missing.</p>
			{/each}
			{#each data.resolved as r (r.key)}<div class="sys-small sys-ok" style="border-top: 1px solid #1F232C; padding-top: 12px">✓ {r.reason} — resolved {when(r.at)}</div>{/each}
		</section>

		<section aria-labelledby="mc" class="sys-card">
			<h2 id="mc" class="sys-h2">Recent manual changes</h2>
			{#if data.edits.length}
				<table class="sys-table">
					<thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">Type</th><th scope="col">Record</th><th scope="col">Change</th></tr></thead>
					<tbody>
						{#each data.edits as e (e.id)}
							{@const ty = TYPE[e.action] ?? [e.action, '']}
							<tr>
								<td class="sys-muted" style="white-space: nowrap">{when(e.at)}</td>
								<td>{e.user}</td>
								<td><span class="pill {ty[1]}">{ty[0]}</span></td>
								<td><strong>{KIND[e.kind ?? ''] ?? e.kind ?? ''}{e.entityId ? ` · ${e.entityId}` : ''}</strong></td>
								<td style="font-size: 14px">{change(e.after)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{:else}<p class="sys-note">No manual changes yet.</p>{/if}
		</section>
	</div>

	<div class="sys-col-side">
		<section aria-labelledby="eg" class="sys-card">
			<h2 id="eg" class="sys-h2">Edit game data</h2>
			<p class="sys-note">Fallbacks fill in only while no source has a value and retire by themselves. Overrides always win until you clear them.</p>
			<div class="kinds">
				{#each EDIT_KINDS as [k, label] (k)}<a class="sys-btn kind" href="/admin/data/{game}/{k}">{label}</a>{/each}
			</div>
			<label class="sys-field">Game<select class="sys-select" bind:value={game}><option value="zzz">Zenless Zone Zero</option></select></label>
		</section>
		<section aria-labelledby="si" class="sys-card">
			<h2 id="si" class="sys-h2">Import a synergy list</h2>
			<p class="sys-note">
				Paste an agent's synergy section from a guide, one bullet per group. Only who is named, and in which group,
				is kept: each pair becomes a proposal in Team Builder's rule review ({data.groupPoints.slice(0, 3).join(', ')}… points
				for the first groups, editable when you approve).
			</p>
			<form method="POST" action="?/synergy" use:stay class="si">
				<label class="sys-field">Agent
					<select class="sys-select" name="agent" required>
						<option value="">Pick an agent…</option>
						{#each data.agents as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
					</select>
				</label>
				<label class="sys-field">Synergy list<textarea class="sys-input" name="text" rows="8" required placeholder="* [Velina](…) - …&#10;* [Aria](…) [Promeia](…) - …"></textarea></label>
				<label class="sys-field">Source page (optional)<input class="sys-input" name="url" type="url" placeholder="https://…" /></label>
				<button class="sys-btn primary">Propose rules</button>
			</form>
			{#if form && 'synergy' in form && form.synergy}
				{@const r = form.synergy}
				<div class="sys-small si-result" role="status">
					{#if 'error' in r && r.error}<span class="sys-bad">{r.error}</span>
					{:else if 'groups' in r}
						<strong>{r.agent}: {r.proposed} proposed{r.skipped ? `, ${r.skipped} already had a rule` : ''}.</strong>
						{#each r.groups as g, i (i)}<div>Group {i + 1} ({data.groupPoints[Math.min(i, data.groupPoints.length - 1)]} pts): {g.join(', ')}</div>{/each}
						{#if r.proposed}<a class="u" href="/zzz/team">Review in Team Builder →</a>{/if}
					{/if}
					{#if 'unknown' in r && r.unknown?.length}<div class="sys-muted">Not recognised: {r.unknown.join(', ')}</div>{/if}
				</div>
			{/if}
		</section>
		<section aria-labelledby="wa" class="sys-card">
			<h2 id="wa" class="sys-h2">Where admin alerts go</h2>
			<div class="sys-row">
				<span class="pill {data.channels.adminDiscord || data.channels.discord ? 'ok' : ''}">Discord{data.channels.adminDiscord ? ' · admin channel' : ''}</span>
				<span class="pill {data.channels.email ? 'ok' : ''}">Email</span>
				<span class="pill">Push</span>
			</div>
			<p class="sys-note">Kept apart from your own alerts so failures don't bury wanted-agent news. Choose which admin alerts to send in <a class="u" href="/settings">Settings</a>.</p>
		</section>
	</div>
</div>

<style>
	.block { display: flex; flex-direction: column; gap: 8px; padding: 14px 0 4px; border-top: 1px solid #1f232c; }
	.gap { display: flex; gap: 12px; align-items: center; padding: 14px 0; border-top: 1px solid #1f232c; }
	.kinds { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
	.kind { justify-content: flex-start; }
	.si { display: flex; flex-direction: column; gap: 10px; }
	.si-result { display: flex; flex-direction: column; gap: 4px; margin-top: 12px; padding-top: 12px; border-top: 1px solid #1f232c; color: #c9ced9; }
</style>
