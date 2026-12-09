<!--
  Today, as the mockup (ZZZ-Today.dc.html): "Today in ZZZ" ticked off from the live HoYoLAB notes, the
  daily check-in for each HoYoverse game, then the Inter-Knot membership, Traveling Mimo and codes on the
  right. Without live notes, the left list is a manual checklist ticked here and reset each day.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { rootUrl } from '#lib/hosts.ts';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();

	/** "3h 44m" from seconds. */
	const hm = (s: number) => `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
	/** "4 min ago" / "2h ago" / "3d ago". */
	const ago = (iso: string) => {
		const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
		return m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
	};
	const left = (iso: string) => `${Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 3600_000))}h left`;
	const shortDay = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase();

	/** One row of the live list: done (green tick) or to do (orange ring), with an optional bar. */
	type Row = { name: string; right: string; done: boolean; bar?: number; note?: string };
	const n = $derived(data.notes);
	const rows = $derived<Row[]>(
		n
			? [
					...(n.battery
						? [{ name: 'Battery Charge', right: `${n.battery.current} / ${n.battery.max}${n.battery.secondsToFull > 0 ? ` · full in ${hm(n.battery.secondsToFull)}` : ' · full'}`, done: false, bar: n.battery.current / n.battery.max, note: 'Spend it on Goals & Farming runs' }]
						: []),
					...(n.engagement
						? [{ name: 'Daily activity', right: `${n.engagement.current} / ${n.engagement.max}`, done: n.engagement.current >= n.engagement.max, bar: n.engagement.current / n.engagement.max, note: n.engagement.current >= n.engagement.max ? undefined : 'Finish a Combat Simulation to cap it' }]
						: []),
					{ name: 'Scratch card', right: n.scratchCardDone ? 'Done' : 'To do', done: !!n.scratchCardDone },
					...(n.videoStore
						? [{ name: 'Video store', right: n.videoStore.replace(/_/g, ' ').replace('AVAILABLE', 'READY'), done: n.videoStore === 'DONE' || n.videoStore === 'CURRENTLY_OPEN', note: n.videoStore === 'REVENUE_AVAILABLE' ? 'Collect at the store' : undefined }]
						: []),
					...(n.bounty
						? [{ name: 'Hollow Zero bounty', right: `Weekly · ${n.bounty.current} / ${n.bounty.max}`, done: n.bounty.current >= n.bounty.max, bar: n.bounty.current / n.bounty.max, note: 'Resets Monday' }]
						: []),
					...(n.ridusWeekly
						? [{ name: 'Ridu weekly', right: `${n.ridusWeekly.current} / ${n.ridusWeekly.max}`, done: n.ridusWeekly.current >= n.ridusWeekly.max, bar: n.ridusWeekly.current / n.ridusWeekly.max }]
						: []),
				]
			: [],
	);
	const membershipDays = $derived(n?.membership?.open ? Math.floor(n.membership.secondsLeft / 86_400) : null);
	let copied = $state('');
	const copy = async (code: string) => {
		await navigator.clipboard.writeText(code);
		copied = code;
	};
</script>

<div class="zz-meta">ZENLESS ZONE ZERO{data.version ? ` · v${data.version}` : ''} · synced {ago(data.syncedAt)}</div>
<div>
	<h1 class="zz-h1">Today</h1>
	<p class="zz-lead">Everything to do today, ticked off from your live account. Check-in, codes and Mimo run on their own; the rest is yours.</p>
</div>

<div class="zz-cols" style="gap: 16px; align-items: flex-start">
	<div class="col" style="flex: 3 1 560px">
		<section class="zz-card" aria-labelledby="live">
			<div class="zz-titlerow"><h2 id="live" class="zz-h2s">Today in ZZZ</h2><span class="zz-monol">{data.notes ? `Live from HoYoLAB · updated ${ago(data.notesAt ?? data.syncedAt)}` : 'Checklist · resets each day'}</span></div>
			{#if data.notes}
				{#each rows as r (r.name)}
					<div class="item">
						<span class="mark {r.done ? 'ok' : 'todo'}" aria-label={r.done ? 'Done' : 'To do'}>{r.done ? '✓' : ''}</span>
						<div class="body">
							<div class="zz-between"><strong>{r.name}</strong><span class="zz-monol">{r.right}</span></div>
							{#if r.bar !== undefined}<div class="zz-bar"><span style="width: {Math.min(100, r.bar * 100)}%"></span></div>{/if}
							{#if r.note}<span class="zz-sub" style="font-size: 12px">{r.note}</span>{/if}
						</div>
					</div>
				{/each}
			{:else}
				{#each data.checklist as c (c.item)}
					<form method="POST" action="?/tick" use:enhance class="item">
						<input type="hidden" name="item" value={c.item} />
						<button class="mark {c.done ? 'ok' : 'todo'} btn" aria-pressed={c.done} aria-label="{c.done ? 'Untick' : 'Tick'} {c.item}">{c.done ? '✓' : ''}</button>
						<div class="body"><div class="zz-between"><strong class:struck={c.done}>{c.item}</strong><span class="zz-monol">{c.done ? 'Done' : ''}</span></div></div>
					</form>
				{/each}
				<p class="zz-sub" style="margin: 12px 0 0">{data.linked ? 'Live progress arrives with the next sync (every 30 minutes).' : 'Link HoYoLAB for live progress.'} <a class="zz-lime" href={rootUrl('/accounts')}>Accounts &amp; imports →</a></p>
			{/if}
		</section>

		<section class="zz-card" aria-labelledby="checkin">
			<div class="zz-titlerow"><h2 id="checkin" class="zz-h2s">Daily check-in</h2><span class="zz-monol">{data.auto.checkin ? 'Auto after the daily reset' : 'Auto check-in off'}</span></div>
			{#each data.checkins as c (c.id)}
				<div class="item">
					<span class="mark {c.ok ? 'ok' : 'todo'}" aria-label={c.ok ? 'Claimed' : 'Not claimed'}>{c.ok ? '✓' : ''}</span>
					<div class="body">
						<div class="zz-between"><strong>{c.name}</strong><span class="zz-monol">{!c.linked ? 'Off' : c.ok ? (c.reward ?? `Claimed · ${c.currency}`) : c.result ? c.result.replace(/_/g, ' ') : 'Not yet today'}</span></div>
						{#if !c.linked}<span class="zz-sub" style="font-size: 12px">Not linked — link it on Accounts if you play it</span>{/if}
					</div>
				</div>
			{/each}
			{#if data.dailies}
				<div class="item">
					<span class="mark {data.dailies.result === 'ok' ? 'ok' : 'todo'}" aria-hidden="true">{data.dailies.result === 'ok' ? '✓' : ''}</span>
					<div class="body">
						<div class="zz-between"><strong>In-game dailies</strong><span class="zz-monol">{data.dailies.result === 'none' ? 'No run yet' : data.dailies.result === 'ok' ? 'Done' : data.dailies.result}{data.dailies.durationS ? ` · ${data.dailies.durationS < 60 ? `${data.dailies.durationS} s` : `${Math.round(data.dailies.durationS / 60)} min`}` : ''}{data.dailies.at ? ` · ${new Date(data.dailies.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}</span></div>
						{#if data.dailies.error}<span class="zz-sub" style="font-size: 12px">{data.dailies.error}</span>{/if}
					</div>
				</div>
			{/if}
			<p class="zz-sub" style="margin: 12px 0 0">Missed-day alert on · streak {data.streak} day{data.streak === 1 ? '' : 's'}</p>
		</section>
	</div>

	<div class="col" style="flex: 2 1 380px">
		{#if membershipDays !== null}
			<section class="zz-light" style="background: #d4f34a" aria-label="Inter-Knot membership">
				<span class="zz-monob" style="color: #141414; letter-spacing: 0.08em">INTER-KNOT MEMBERSHIP</span>
				<span style="font: 400 40px/1 Anton, sans-serif">{membershipDays} days left</span>
				<span style="font-size: 14px">Shown from your live account.</span>
			</section>
		{/if}

		<section class="zz-card" aria-labelledby="mimo">
			<div class="zz-titlerow"><h2 id="mimo" class="zz-h2s">Traveling Mimo</h2><span class="zz-monol">HoYoLAB event · {data.auto.mimo ? 'auto' : 'off'}</span></div>
			{#if data.mimo}
				<div class="item"><span class="mark ok" aria-hidden="true">✓</span><div class="body"><div class="zz-between"><strong>Tasks</strong><span class="zz-monol">{data.mimo.finished} done today</span></div><span class="zz-sub" style="font-size: 12px">Tasks that need a post or in-game action stay for you</span></div></div>
				<div class="item"><span class="mark ok" aria-hidden="true">✓</span><div class="body"><div class="zz-between"><strong>Points</strong><span class="zz-monol">{data.mimo.points.toLocaleString('en-US')}</span></div></div></div>
			{:else}
				<p class="zz-sub" style="margin: 10px 0 0">{data.auto.mimo ? 'No Mimo run yet: it runs once a day.' : 'Turn on Traveling Mimo in Settings to finish the no-action tasks each day.'}</p>
			{/if}
		</section>

		<section class="zz-card" aria-labelledby="codes">
			<div class="zz-titlerow"><h2 id="codes" class="zz-h2s">Codes</h2><span class="zz-monol">{data.auto.redeem && data.linked ? 'Auto-redeem' : 'Copy to redeem'}</span></div>
			{#each data.codes as c (c.code)}
				<div class="item">
					<span class="mark {c.redeemed ? 'ok' : 'todo'}" aria-hidden="true">{c.redeemed ? '✓' : ''}</span>
					<div class="body">
						<div class="zz-between">
							<button class="code" onclick={() => copy(c.code)} aria-label="Copy {c.code}">{c.code}</button>
							<span class="zz-monol">{c.redeemed ? `Redeemed${c.at ? ` ${Date.now() - Date.parse(c.at) < 86_400_000 ? ago(c.at).toUpperCase() : shortDay(c.at)}` : ''}` : copied === c.code ? 'Copied' : 'New'}</span>
						</div>
						<span class="zz-sub" style="font-size: 12px">{c.rewards}</span>
					</div>
				</div>
			{:else}<p class="zz-sub" style="margin: 10px 0 0">No active codes.</p>{/each}
		</section>

		{#if data.webEvents.length}
			<section class="zz-card" aria-labelledby="web">
				<div class="zz-titlerow"><h2 id="web" class="zz-h2s">Web events</h2><span class="zz-monol">HoYoLAB · until done</span></div>
				{#each data.webEvents as w (w.id)}
					<div class="item">
						<span class="mark todo" aria-hidden="true"></span>
						<div class="body">
							<div class="zz-between"><strong>{#if w.url}<a href={w.url} target="_blank" rel="noreferrer" style="color: inherit">{w.name}</a>{:else}{w.name}{/if}</strong><span class="zz-monol">{left(w.endAt)}</span></div>
							<div class="zz-between" style="margin-top: 4px">
								<span class="zz-sub" style="font-size: 12px">{w.amount ? `${w.amount} Polychromes` : 'Rewards in the notice'}</span>
								<form method="POST" action="?/webdone" use:enhance><input type="hidden" name="id" value={w.id} /><button class="zz-btn">Done</button></form>
							</div>
						</div>
					</div>
				{/each}
			</section>
		{/if}

		{#if data.ending.length}
			<section class="zz-card" aria-labelledby="ending">
				<h2 id="ending" class="zz-h2s">Ending soon</h2>
				{#each data.ending as e (e.id)}<div class="item"><span class="mark todo" aria-hidden="true"></span><div class="body"><div class="zz-between"><strong><a href="{data.base}/events/{e.id}" style="color: inherit">{e.name}</a></strong><span class="zz-monol">{left(e.endAt)}</span></div></div></div>{/each}
			</section>
		{/if}
	</div>
</div>

<style>
	/* The mockup sets its mono status labels in capitals. */
	.zz-monol { text-transform: uppercase; }
	.col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
	.item { display: flex; gap: 14px; align-items: flex-start; padding: 12px 0; border-top: 1px solid #2c2c2c; margin: 0; }
	.body { flex: 1; display: flex; flex-direction: column; gap: 6px; min-width: 0; }
	.body strong { font-size: 15px; color: #f1f1ec; }
	/* The mockup's status marks: a green tick when done, an orange ring when there is something to do. */
	.mark { width: 14px; height: 14px; flex: none; margin-top: 3px; display: grid; place-items: center; font: 700 13px Archivo, sans-serif; }
	.mark.ok { color: #5ee0a6; }
	.mark.todo { border: 2px solid #ff8a3d; border-radius: 50%; width: 10px; height: 10px; margin: 5px 2px 0; }
	.btn { background: none; cursor: pointer; padding: 0; }
	.struck { text-decoration: line-through; color: #a3a39c !important; }
	.code { background: none; border: 0; padding: 0; cursor: pointer; font: 700 15px Archivo, sans-serif; color: #f1f1ec; text-align: left; }
</style>
