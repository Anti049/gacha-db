// Settings: data sources (health, last run, sync now), beta data, profiles, automation, income sources,
// and the iCal link. Everything here writes profile settings or profiles; the worker reads them.

import { getDb, t } from '@gp/db';
import { ZZZ_RECURRING } from '@gp/engine';
import { fail, redirect } from '@sveltejs/kit';
import { desc, eq, like } from 'drizzle-orm';
import { readSettings, updateSettings } from '#lib/server/cache.ts';
import { runJob } from '#lib/server/worker.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const db = getDb();
	const jobs = db
		.select()
		.from(t.jobs)
		.where(like(t.jobs.name, 'job:%'))
		.orderBy(desc(t.jobs.id))
		.limit(500)
		.all();
	const lastJob = new Map<string, (typeof jobs)[number]>();
	for (const j of jobs) if (!lastJob.has(j.name)) lastJob.set(j.name, j);
	const settings = readSettings(locals.profileId);
	return {
		title: 'Settings',
		sources: db.select().from(t.sourceHealth).all(),
		jobs: [...lastJob.values()].map((j) => ({
			name: j.name.slice(4),
			status: j.status,
			finishedAt: j.finishedAt,
			error: j.error,
		})),
		profiles: db.select({ id: t.profiles.id, name: t.profiles.name }).from(t.profiles).all(),
		settings: {
			beta: settings.beta === true,
			autoRedeem: settings.autoRedeem !== false,
			mimo: settings.mimo === true,
			icalToken: (settings.icalToken as string | undefined) ?? null,
			income: ((settings.income as { enabled?: string[] } | undefined)?.enabled ??
				ZZZ_RECURRING.filter((s) => s.enabledByDefault).map((s) => s.id)) as string[],
		},
		recurring: ZZZ_RECURRING,
	};
};

const PROFILE_COOKIE = 'gp_profile';
export const actions: Actions = {
	toggle: async ({ request, locals }) => {
		const key = String((await request.formData()).get('key'));
		if (!['beta', 'autoRedeem', 'mimo'].includes(key)) return fail(400, { error: 'Unknown setting' });
		updateSettings(locals.profileId, (s) => {
			// autoRedeem defaults to on, the others to off.
			const cur = key === 'autoRedeem' ? s[key] !== false : s[key] === true;
			s[key] = !cur;
		});
		return { ok: true };
	},
	income: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id'));
		if (!ZZZ_RECURRING.some((r) => r.id === id)) return fail(400, { error: 'Unknown income source' });
		updateSettings(locals.profileId, (s) => {
			const cur = new Set(
				(s.income as { enabled?: string[] } | undefined)?.enabled ??
					ZZZ_RECURRING.filter((r) => r.enabledByDefault).map((r) => r.id),
			);
			if (cur.has(id)) cur.delete(id);
			else cur.add(id);
			s.income = { enabled: [...cur] };
		});
		await runJob('engine');
		return { ok: true };
	},
	ical: async ({ locals }) => {
		// A new random token replaces the old one, so a leaked link can be revoked.
		const token = Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url');
		updateSettings(locals.profileId, (s) => {
			s.icalToken = token;
		});
		return { ok: true };
	},
	addProfile: async ({ request, cookies }) => {
		const name = String((await request.formData()).get('name') ?? '')
			.trim()
			.slice(0, 40);
		if (!name) return fail(400, { error: 'A profile needs a name' });
		const p = getDb()
			.insert(t.profiles)
			.values({ name, settings: {} })
			.returning({ id: t.profiles.id })
			.get();
		cookies.set(PROFILE_COOKIE, String(p.id), {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			maxAge: 60 * 60 * 24 * 365,
		});
		return { ok: true };
	},
	rename: async ({ request }) => {
		const f = await request.formData();
		const name = String(f.get('name') ?? '')
			.trim()
			.slice(0, 40);
		if (!name) return fail(400, { error: 'A profile needs a name' });
		getDb()
			.update(t.profiles)
			.set({ name })
			.where(eq(t.profiles.id, Number(f.get('id'))))
			.run();
		return { ok: true };
	},
	switchProfile: async ({ request, cookies }) => {
		const id = Number((await request.formData()).get('id'));
		if (!getDb().select().from(t.profiles).where(eq(t.profiles.id, id)).get())
			return fail(404, { error: 'No such profile' });
		cookies.set(PROFILE_COOKIE, String(id), {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			maxAge: 60 * 60 * 24 * 365,
		});
		redirect(303, request.headers.get('referer') ?? '/');
	},
};
