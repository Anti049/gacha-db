// Accounts: the HoYoLAB sign-in stepper (credentials → captcha → email code → linked), a cookie paste
// alternative, the Enka UID fallback and the signal-log import. Every sidecar call happens here on the
// server; the browser never talks to the sidecar. Passwords are passed through once and never stored.

import { getDb, t } from '@gp/db';
import { pityFromLog } from '@gp/engine';
import { importEnkaShowcase } from '@gp/server';
import {
	importGachaLog,
	importHoyolab,
	type LoginStep,
	loginCaptcha,
	loginEmailCode,
	loginStart,
	parseCookies,
	SidecarError,
} from '@gp/sidecar';
import { fail } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { runJob } from '#lib/server/worker.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => ({
	title: 'Accounts',
	accounts: getDb()
		.select({
			id: t.accounts.id,
			provider: t.accounts.provider,
			game: t.accounts.game,
			uid: t.accounts.uid,
			nickname: t.accounts.nickname,
			server: t.accounts.server,
			level: t.accounts.level,
			status: t.accounts.status,
			lastSyncAt: t.accounts.lastSyncAt,
		})
		.from(t.accounts)
		.where(eq(t.accounts.profileId, locals.profileId))
		.all(),
	// Pull history numbers under the import (mockup): total, exclusive pity, 50/50 state, average per S-rank.
	history: (() => {
		const rows = getDb().select().from(t.pulls).where(eq(t.pulls.profileId, locals.profileId)).all();
		const agent = pityFromLog(rows).agent;
		const sCount = rows.filter((r) => r.rarity === 'S' && r.bannerType === 'agent').length;
		const agentPulls = rows.filter((r) => r.bannerType === 'agent').length;
		return {
			total: rows.length,
			pity: agent?.pity ?? null,
			guaranteed: agent?.guaranteed ?? false,
			avg: sCount ? agentPulls / sCount : null,
		};
	})(),
});

/** Friendly text for the sidecar's error codes. */
const MESSAGES: Record<string, string> = {
	login_failed: 'HoYoLAB says the email or password is wrong.',
	captcha_failed: 'The captcha did not verify. Start again.',
	code_rate_limited: 'Too many email codes were requested. Wait a few minutes.',
	login_expired: 'This sign-in expired after 10 minutes. Start again.',
	cookies_expired: 'Those cookies have expired. Copy fresh ones.',
	authkey_expired:
		'That signal-history link has expired (they last about a day). Open the history in-game and copy a new one.',
	authkey_invalid: 'That link has no valid authkey. Copy the whole signal-history URL.',
	unreachable: 'The HoYoLAB sidecar is not running. Start it (see services/hoyo-sidecar/README.md).',
};
const problem = (e: unknown) => {
	const code = e instanceof SidecarError ? e.code : 'error';
	return fail(400, { error: MESSAGES[code] ?? (e instanceof Error ? e.message : String(e)), code });
};

/** The last step: seal and store the cookies, one account per linked game, then sync the roster. */
async function finish(profileId: number, step: LoginStep) {
	if (step.status !== 'done')
		return {
			step: step.status,
			loginId: step.login_id,
			...(step.status === 'captcha' ? { mmt: step.mmt } : {}),
		};
	const linked = await importHoyolab(getDb(), profileId, step.cookies);
	await runJob('roster');
	await runJob('notes');
	return { step: 'linked', linked };
}

export const actions: Actions = {
	start: async ({ request, locals }) => {
		const f = await request.formData();
		try {
			return await finish(
				locals.profileId,
				await loginStart(String(f.get('email') ?? ''), String(f.get('password') ?? '')),
			);
		} catch (e) {
			return problem(e);
		}
	},
	captcha: async ({ request, locals }) => {
		const f = await request.formData();
		try {
			return await finish(
				locals.profileId,
				await loginCaptcha(String(f.get('loginId')), JSON.parse(String(f.get('result') ?? '{}'))),
			);
		} catch (e) {
			return problem(e);
		}
	},
	emailCode: async ({ request, locals }) => {
		const f = await request.formData();
		try {
			return await finish(
				locals.profileId,
				await loginEmailCode(String(f.get('loginId')), String(f.get('code') ?? '')),
			);
		} catch (e) {
			return problem(e);
		}
	},
	cookies: async ({ request, locals }) => {
		const f = await request.formData();
		try {
			return await finish(locals.profileId, {
				status: 'done',
				cookies: parseCookies(String(f.get('cookies') ?? '')),
			});
		} catch (e) {
			return problem(e);
		}
	},
	uid: async ({ request, locals }) => {
		const uid = String((await request.formData()).get('uid') ?? '').trim();
		try {
			const r = await importEnkaShowcase(getDb(), locals.profileId, uid);
			await runJob('engine');
			return { step: 'uid', ...r };
		} catch (e) {
			return problem(e);
		}
	},
	gachaLog: async ({ request, locals }) => {
		const url = String((await request.formData()).get('url') ?? '').trim();
		try {
			const r = await importGachaLog(getDb(), locals.profileId, url);
			await runJob('engine');
			return { step: 'gachaLog', ...r };
		} catch (e) {
			return problem(e);
		}
	},
	remove: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		getDb()
			.delete(t.accounts)
			.where(and(eq(t.accounts.id, id), eq(t.accounts.profileId, locals.profileId)))
			.run();
		return { step: 'removed' };
	},
};
