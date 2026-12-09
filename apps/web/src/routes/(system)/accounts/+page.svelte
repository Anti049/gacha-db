<!-- Accounts & imports, as the mockup (Accounts.dc.html): the HoYoLAB sign-in (password, captcha, email code)
     or pasted cookies, the linked game accounts, pull history import, other games and the UID fallback.
     The captcha is Geetest's own widget, loaded only when HoYoLAB asks for it. -->
<script lang="ts">
	import { stay } from '#lib/ui/stay.ts';
	import { enhance } from '$app/forms';
	import { GAMES } from '#lib/hosts.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	type Mmt = { gt?: string; challenge?: string; new_captcha?: number; captcha_id?: string };
	const f = $derived(form as { step?: string; loginId?: string; mmt?: Mmt; linked?: { game: string; uid: string; nickname: string }[]; error?: string; shown?: number; written?: number; read?: number; added?: number } | null);
	let captchaForm = $state<HTMLFormElement>();
	let captchaResult = $state('');
	let captchaError = $state('');

	// Step 2: load Geetest (v3, or v4 when the challenge has a captcha_id) and post its result to ?/captcha.
	$effect(() => {
		if (f?.step !== 'captcha' || !f.mmt) return;
		const mmt = f.mmt;
		const v4 = !!mmt.captcha_id;
		const s = document.createElement('script');
		s.src = v4 ? 'https://static.geetest.com/v4/gt4.js' : 'https://static.geetest.com/static/js/gt.0.4.9.js';
		s.onload = () => {
			const w = window as unknown as Record<string, (cfg: object, cb: (o: GeetestObj) => void) => void>;
			const done = (result: object) => {
				captchaResult = JSON.stringify(result);
				queueMicrotask(() => captchaForm?.requestSubmit());
			};
			if (v4)
				w.initGeetest4?.({ captchaId: mmt.captcha_id, product: 'bind', riskType: 'slide' }, (o) => {
					o.onReady(() => o.showCaptcha?.());
					o.onSuccess(() => done(o.getValidate()));
					o.onError(() => (captchaError = 'The captcha failed to load. Start again.'));
				});
			else
				w.initGeetest?.({ gt: mmt.gt, challenge: mmt.challenge, offline: false, new_captcha: !!mmt.new_captcha, product: 'bind' }, (o) => {
					o.onReady(() => o.verify?.());
					o.onSuccess(() => done(o.getValidate()));
					o.onError(() => (captchaError = 'The captcha failed to load. Start again.'));
				});
		};
		document.head.appendChild(s);
		return () => s.remove();
	});
	interface GeetestObj { onReady(f: () => void): void; onSuccess(f: () => void): void; onError(f: () => void): void; getValidate(): object; verify?(): void; showCaptcha?(): void }
	const step = $derived(f?.step === 'captcha' ? 2 : f?.step === 'email_code' ? 3 : f?.step === 'linked' ? 4 : 1);
	const gameName = (id: string | null) => GAMES.find((g) => g.id === id)?.name ?? id ?? '';
	const gameColor = (id: string | null) => GAMES.find((g) => g.id === id)?.color ?? '#9AA1AF';
	/** UIDs are shown masked, as in the mockup. */
	const mask = (uid: string | null) => (uid && uid.length > 4 ? `${uid.slice(0, 2)}•••••${uid.slice(-2)}` : (uid ?? ''));
	let mode = $state<'password' | 'cookies'>('password');
</script>

<svelte:head><title>Accounts &amp; imports · Gacha Planner</title></svelte:head>

<header>
	<div class="sys-eyebrow">Profile: {data.profiles.find((p) => p.id === data.profileId)?.name ?? ''}</div>
	<h1 class="sys-h1">Accounts &amp; imports</h1>
</header>

<div class="sys-cols">
	<div class="sys-col-main" style="flex: 3 1 560px">
		<section aria-labelledby="hl" class="sys-card">
			<div class="sys-h2-row">
				<h2 id="hl" class="sys-h2">HoYoLAB account</h2>
				<span class="sys-tiny">Zenless Zone Zero · Genshin Impact · Honkai: Star Rail</span>
			</div>
			{#if f?.error}<p class="sys-bad sys-note" role="alert">{f.error}</p>{/if}
			{#if step === 1}
				<div role="tablist" aria-label="How to sign in" class="tabs">
					<button type="button" role="tab" aria-selected={mode === 'password'} class="tab" onclick={() => (mode = 'password')}>Email &amp; password</button>
					<button type="button" role="tab" aria-selected={mode === 'cookies'} class="tab" onclick={() => (mode = 'cookies')}>Paste cookies</button>
				</div>
				{#if mode === 'password'}
					<form method="POST" action="?/start" use:enhance class="narrow">
						<label class="sys-field">Email<input class="sys-input" name="email" type="email" autocomplete="username" placeholder="you@example.com" required /></label>
						<label class="sys-field">Password<input class="sys-input" name="password" type="password" autocomplete="current-password" required /></label>
						<button class="sys-btn primary wide">Sign in to HoYoLAB</button>
						<p class="sys-note">Your password goes to HoYoLAB once and is never stored. The app keeps only the session cookies HoYoLAB returns, encrypted on your server, and asks you to sign in again when they expire.</p>
					</form>
				{:else}
					<form method="POST" action="?/cookies" use:enhance class="narrow">
						<label class="sys-field">Cookies from a signed-in HoYoLAB tab<textarea class="sys-input" name="cookies" rows="3" placeholder="ltuid_v2=…; ltoken_v2=…; cookie_token_v2=…"></textarea></label>
						<button class="sys-btn primary wide">Link account</button>
						<p class="sys-note">Stored encrypted on your server, like a password sign-in.</p>
					</form>
				{/if}
			{:else if step === 2}
				<div class="narrow">
					<p style="margin: 0; font-size: 15px">HoYoLAB wants a captcha before it lets you in.</p>
					<div class="captcha">{#if captchaError}<span class="sys-bad">{captchaError}</span>{:else}HoYoLAB's captcha (Geetest) appears here{/if}</div>
					<form method="POST" action="?/captcha" use:enhance bind:this={captchaForm}>
						<input type="hidden" name="loginId" value={f?.loginId} />
						<input type="hidden" name="result" value={captchaResult} />
						<button class="sys-btn primary wide" disabled={!captchaResult}>Continue</button>
					</form>
				</div>
			{:else if step === 3}
				<form method="POST" action="?/emailCode" use:enhance class="narrow">
					<input type="hidden" name="loginId" value={f?.loginId} />
					<p style="margin: 0; font-size: 15px">HoYoLAB sent a verification code to your email.</p>
					<label class="sys-field">6-digit code<input class="sys-input mono" name="code" inputmode="numeric" pattern="[0-9]{'{'}6{'}'}" maxlength="6" placeholder="000000" autocomplete="one-time-code" required /></label>
					<button class="sys-btn primary wide">Verify</button>
				</form>
			{/if}
			{#if data.accounts.length || step === 4}
				<div class="sys-ok" style="font-weight: 600">Connected — {data.accounts.length} game account{data.accounts.length === 1 ? '' : 's'} found</div>
				{#each data.accounts as a (a.id)}
					<div class="sys-line">
						<div>
							<div><span class="sys-dot" style="display: inline-block; background: {gameColor(a.game)}; margin-right: 8px"></span><strong>{gameName(a.game)}</strong> · UID {mask(a.uid)}{a.level ? ` · Lv ${a.level}` : ''}{a.nickname ? ` · ${a.nickname}` : ''}</div>
							<div class="sys-small" style="margin-top: 6px">{a.status === 'ok' ? (a.lastSyncAt ? `Synced ${new Date(a.lastSyncAt).toLocaleString()}` : 'Not synced yet') : 'Signed out by HoYoLAB: sign in again'}</div>
						</div>
						<form method="POST" action="?/remove" use:enhance><input type="hidden" name="id" value={a.id} /><button class="sys-btn" aria-label="Unlink {gameName(a.game)} {a.uid}">Unlink</button></form>
					</div>
				{/each}
				{#if data.accounts.length}
					<div class="sys-row">
						<form method="POST" action="/settings?/syncAll" use:stay><button class="sys-btn primary">Sync now</button></form>
					</div>
				{/if}
			{/if}
		</section>

		<section aria-labelledby="ph" class="sys-card">
			<h2 id="ph" class="sys-h2">Pull history import</h2>
			<p style="margin: 0; font-size: 15px; line-height: 1.45">Open the pull history in the game (Signal Search → Details → History), then paste the link it opens (it lasts about a day). This gives exact pity and 50/50 state for every banner.</p>
			<form method="POST" action="?/gachaLog" use:enhance class="narrow" style="max-width: none">
				<label class="sys-field">History link<input class="sys-input mono" name="url" type="url" placeholder="https://public-operation-nap-sg.hoyoverse.com/…authkey=…" required /></label>
				<div><button class="sys-btn primary">Import</button></div>
			</form>
			{#if f?.step === 'gachaLog'}<p class="sys-ok sys-note">Read {f.read} pulls, {f.added} new.</p>{/if}
			<div class="stats">
				<div><b>{data.history.total.toLocaleString()}</b><span>ZZZ pulls imported</span></div>
				<div><b>{data.history.pity ?? '—'} / 90</b><span>Exclusive pity</span></div>
				<div><b>50/50</b><span>{data.history.pity === null ? 'unknown' : data.history.guaranteed ? 'lost: next is guaranteed' : 'not lost'}</span></div>
				<div><b>{data.history.avg ? data.history.avg.toFixed(1) : '—'}</b><span>avg pulls per S-rank</span></div>
			</div>
		</section>
	</div>

	<div class="sys-col-side" style="flex: 2 1 320px">
		<section aria-labelledby="og" class="sys-card">
			<h2 id="og" class="sys-h2">Other games</h2>
			<div class="sys-line" style="flex-direction: column"><strong>Wuthering Waves</strong><span class="sys-small">No account sign-in — paste the Convene history link for pity and history (arrives with its adapter)</span></div>
			<div class="sys-line"><strong>Arknights: Endfield</strong><span class="sys-muted">Source not set up yet</span></div>
			<div class="sys-line"><strong>Silver Palace</strong><span class="sys-muted">Available after launch</span></div>
			<h3 class="h3">No HoYoLAB account? Use your UID</h3>
			<p class="sys-note">Reads only the agents in your in-game showcase (via Enka.Network).</p>
			<form method="POST" action="?/uid" use:enhance>
				<label class="sys-field">ZZZ UID
					<span class="sys-row" style="flex-wrap: nowrap"><input class="sys-input" name="uid" inputmode="numeric" placeholder="1300000000" required /><button class="sys-btn" style="white-space: nowrap">Load showcase</button></span>
				</label>
			</form>
			{#if f?.step === 'uid'}<p class="sys-ok sys-note">Imported {f.written} of {f.shown} showcased agents.</p>{/if}
		</section>
	</div>
</div>

<style>
	.tabs { display: flex; gap: 6px; }
	.tab { padding: 6px 12px; border-radius: 99px; border: 1px solid #2a2f3a; background: transparent; color: #9aa1af; font: 600 13px 'Inter Variable', Inter, sans-serif; cursor: pointer; }
	.tab[aria-selected='true'] { background: #2a3550; border-color: #2a3550; color: #e6e8ee; }
	.narrow { display: flex; flex-direction: column; gap: 12px; max-width: 460px; }
	.captcha { min-height: 160px; border: 1px dashed #2a2f3a; border-radius: 10px; display: grid; place-items: center; color: #9aa1af; font-size: 13px; }
	.mono { font-family: 'JetBrains Mono Variable', monospace; font-size: 13px; }
	.stats { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 14px; border-top: 1px solid #1f232c; padding-top: 14px; }
	.stats div { display: flex; flex-direction: column; }
	.stats b { font: 700 22px 'Space Grotesk', sans-serif; }
	.stats span { font-size: 12px; color: #9aa1af; }
	.h3 { margin: 12px 0 0; font: 700 15px 'Space Grotesk', sans-serif; }
</style>
