<!-- Accounts: HoYoLAB sign-in stepper (1 credentials → 2 captcha → 3 email code → 4 linked), cookie paste,
     Enka UID fallback and signal-log import. The captcha is Geetest's own widget, loaded only on step 2. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { GAMES, gameUrl } from '#lib/hosts.ts';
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
</script>

<svelte:head><title>Accounts · Gacha Planner</title></svelte:head>

<main id="main" class="wrap">
	<a class="link" href="/">← All games</a>
	<h1 class="display">Accounts</h1>

	<section class="card pad">
		<h2 class="display h2">Linked</h2>
		{#each data.accounts as a (a.id)}
			<div class="row card-2 acc">
				<span class="tag" style="color:{a.status === 'ok' ? 'var(--good)' : 'var(--warn)'}">{a.status === 'ok' ? 'OK' : 'Sign in again'}</span>
				<b>{gameName(a.game)}</b><span class="mono">{a.uid}</span><span>{a.nickname ?? ''}{a.level ? ` · Lv. ${a.level}` : ''}</span>
				<span class="small muted grow">{a.lastSyncAt ? `synced ${new Date(a.lastSyncAt).toLocaleString()}` : 'not synced yet'}</span>
				{#if a.game}<a class="link small" href={gameUrl(a.game as never, '/roster')}>Roster →</a>{/if}
				<form method="POST" action="?/remove" use:enhance><input type="hidden" name="id" value={a.id} /><button class="chip" aria-label="Unlink {gameName(a.game)} {a.uid}">Unlink</button></form>
			</div>
		{:else}<p class="muted">No accounts yet. Sign in below.</p>{/each}
	</section>

	<section class="card pad">
		<h2 class="display h2">Sign in with HoYoLAB</h2>
		<ol class="steps" aria-label="Sign-in steps">
			{#each ['Credentials', 'Captcha', 'Email code', 'Connected'] as s, i (s)}<li aria-current={step === i + 1 ? 'step' : undefined} class:done={step > i + 1}>{i + 1}. {s}</li>{/each}
		</ol>
		{#if f?.error}<p class="err" role="alert">{f.error}</p>{/if}
		{#if step === 1}
			<form method="POST" action="?/start" use:enhance class="col">
				<label>Email <input class="input" name="email" type="email" autocomplete="username" required /></label>
				<label>Password <input class="input" name="password" type="password" autocomplete="current-password" required /></label>
				<button class="btn">Sign in</button>
				<p class="small muted">Your password goes to HoYoLAB once to get sign-in cookies. It is never stored or logged; the cookies are kept encrypted.</p>
			</form>
		{:else if step === 2}
			<p>Solve the captcha HoYoLAB asked for.</p>
			{#if captchaError}<p class="err">{captchaError}</p>{/if}
			<form method="POST" action="?/captcha" use:enhance bind:this={captchaForm}>
				<input type="hidden" name="loginId" value={f?.loginId} />
				<input type="hidden" name="result" value={captchaResult} />
			</form>
		{:else if step === 3}
			<form method="POST" action="?/emailCode" use:enhance class="col">
				<input type="hidden" name="loginId" value={f?.loginId} />
				<label>Code from the email HoYoverse sent you <input class="input mono" name="code" inputmode="numeric" pattern="[0-9]{'{'}6{'}'}" maxlength="6" autocomplete="one-time-code" required /></label>
				<button class="btn">Verify</button>
			</form>
		{:else}
			<p>✓ Linked {f?.linked?.map((l) => `${gameName(l.game)} ${l.uid} (${l.nickname})`).join(', ') || 'no supported games on this login'}. Your roster is syncing now.</p>
		{/if}
		<details>
			<summary class="small">Or paste HoYoLAB cookies</summary>
			<form method="POST" action="?/cookies" use:enhance class="col">
				<textarea class="input mono" name="cookies" rows="3" placeholder="ltuid_v2=…; ltoken_v2=…; cookie_token_v2=…" aria-label="Cookies"></textarea>
				<button class="btn">Link</button>
			</form>
		</details>
	</section>

	<div class="grid">
		<section class="card pad">
			<h2 class="display h2">No HoYoLAB? Use your UID</h2>
			<p class="small muted">Reads the agents on your public in-game showcase through Enka.Network.</p>
			<form method="POST" action="?/uid" use:enhance class="row"><input class="input mono" name="uid" inputmode="numeric" placeholder="UID" aria-label="UID" required /><button class="btn">Import</button></form>
			{#if f?.step === 'uid'}<p class="small">Imported {f.written} of {f.shown} showcased agents.</p>{/if}
		</section>
		<section class="card pad">
			<h2 class="display h2">Signal history</h2>
			<p class="small muted">In the game, open Signal Search → Details → History, copy the page link (it lasts about a day) and paste it here. {data.pulls} pulls imported so far.</p>
			<form method="POST" action="?/gachaLog" use:enhance class="row"><input class="input grow" name="url" type="url" placeholder="https://…authkey=…" aria-label="Signal history link" required /><button class="btn">Import</button></form>
			{#if f?.step === 'gachaLog'}<p class="small">Read {f.read} pulls, {f.added} new.</p>{/if}
		</section>
	</div>
</main>

<style>
	.wrap { max-width: 1000px; margin: 0 auto; padding: 24px 20px 60px; display: flex; flex-direction: column; gap: 12px; }
	h1 { font-size: 2.6rem; margin: 0; }
	.pad { padding: 16px; display: flex; flex-direction: column; gap: 8px; }
	.h2 { font-size: 1.3rem; margin: 0; }
	.row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
	.col { display: flex; flex-direction: column; gap: 8px; max-width: 420px; }
	.col label { display: flex; flex-direction: column; gap: 4px; font-size: 0.85rem; }
	.acc { padding: 8px 10px; }
	.grow { flex: 1; }
	.steps { display: flex; gap: 12px; list-style: none; padding: 0; margin: 0; font-size: 0.85rem; color: var(--muted); }
	.steps li[aria-current='step'] { color: var(--accent); font-weight: 700; }
	.steps li.done { color: var(--good); }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 12px; }
	.err { color: var(--bad); }
	.muted { color: var(--muted); }
	.small { font-size: 0.82rem; margin: 0; }
</style>
