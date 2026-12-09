// The hub (mockup Main.dc.html): today's check-ins, one card per game with its live banner and numbers,
// alerts about wanted agents, alert channels, and the last good sync per data source.
import { getDb, t } from '@gp/db';
import { and, desc, eq, gt, inArray } from 'drizzle-orm';
import { readSettings } from '#lib/server/cache.ts';
import { readChannels } from '#lib/server/channels.ts';
import type { PageServerLoad } from './$types';

/** Today in game server time (America, UTC−5, unless GP_SERVER_UTC_OFFSET says otherwise). */
const serverDay = () =>
	new Date(Date.now() + Number(process.env.GP_SERVER_UTC_OFFSET ?? -5) * 3600_000).toISOString().slice(0, 10);

/** The data sources the hub summarises, with the words the mockup uses for them. */
const SOURCES: [string, string][] = [
	['enka-store', 'Enka.Network — agents & W-Engines'],
	['zzz-build', 'zzz-build tiers & teams'],
	['hoyolab-news', 'HoYoLAB notices & events'],
];

export const load: PageServerLoad = async ({ locals }) => {
	const db = getDb();
	const now = new Date().toISOString();
	const pid = locals.profileId;
	const names = new Map(
		db
			.select({ id: t.characters.id, name: t.characters.name })
			.from(t.characters)
			.all()
			.map((c) => [c.id, c.name]),
	);
	const name = (id: string) => names.get(id) ?? id.replace(/^name:/, '');
	const wanted = new Set(
		db
			.select()
			.from(t.wishlist)
			.where(and(eq(t.wishlist.profileId, pid), eq(t.wishlist.wanted, true)))
			.all()
			.map((w) => w.characterId),
	);

	// ZZZ card: version, the live agent banner, roster size, pulls on hand, wanted agents live now.
	const live = db
		.select()
		.from(t.banners)
		.where(and(eq(t.banners.game, 'zzz'), gt(t.banners.endAt, now)))
		.orderBy(t.banners.endAt)
		.all()
		.filter((b) => b.kind === 'character' && (b.startAt ?? '') <= now);
	const version =
		db.select().from(t.versions).where(eq(t.versions.game, 'zzz')).orderBy(desc(t.versions.updateAt)).get()
			?.version ?? null;
	const plan = db
		.select()
		.from(t.engineCache)
		.where(
			and(eq(t.engineCache.profileId, pid), eq(t.engineCache.kind, 'plan'), eq(t.engineCache.key, 'current')),
		)
		.get()?.data as { startPulls?: number } | undefined;
	const zzz = {
		version,
		live: live[0] ? { who: live[0].featuredIds.map(name).join(' & '), end: live[0].endAt } : null,
		agents: db
			.select({ id: t.roster.characterId })
			.from(t.roster)
			.where(and(eq(t.roster.profileId, pid), eq(t.roster.game, 'zzz')))
			.all().length,
		pulls: plan?.startPulls ?? null,
		wantedLive: new Set(live.flatMap((b) => b.featuredIds).filter((id) => wanted.has(id))).size,
	};

	// Check-ins today and codes redeemed today.
	const day = serverDay();
	const checkins = db
		.select()
		.from(t.checkins)
		.where(and(eq(t.checkins.profileId, pid), eq(t.checkins.day, day)))
		.all();
	const accounts = db
		.select({ id: t.accounts.id })
		.from(t.accounts)
		.where(eq(t.accounts.profileId, pid))
		.all()
		.map((a) => a.id);
	const codesToday = accounts.length
		? db
				.select()
				.from(t.redeemed)
				.where(inArray(t.redeemed.accountId, accounts))
				.all()
				.filter((r) => r.status === 'redeemed' && r.at.startsWith(day)).length
		: 0;
	const streak = (() => {
		// Consecutive days back from today with a claimed check-in for any game.
		const days = new Set(
			db
				.select()
				.from(t.checkins)
				.where(eq(t.checkins.profileId, pid))
				.all()
				.filter((c) => c.result === 'claimed' || c.result === 'already_claimed')
				.map((c) => c.day),
		);
		let n = 0;
		for (
			let d = new Date(`${day}T12:00:00Z`);
			days.has(d.toISOString().slice(0, 10));
			d = new Date(d.getTime() - 86_400_000)
		)
			n++;
		return n;
	})();

	// Wanted alerts: banner and announcement events about wanted agents, newest first.
	const alerts = db
		.select()
		.from(t.domainEvents)
		.where(
			inArray(t.domainEvents.type, ['banner.live', 'banner.scheduled', 'banner.soon', 'character.announced']),
		)
		.orderBy(desc(t.domainEvents.id))
		.limit(40)
		.all()
		.flatMap((e) => {
			const p = e.payload as {
				featuredIds?: string[];
				name?: string;
				channelName?: string;
				startAt?: string | null;
				endAt?: string;
				subject?: string;
			};
			const ids = p.featuredIds ?? [...names].filter(([, n]) => n === p.name).map(([id]) => id);
			if (!ids.some((id) => wanted.has(id))) return [];
			const who = ids
				.filter((id) => wanted.has(id))
				.map(name)
				.join(', ');
			const tag = e.type === 'banner.live' ? 'LIVE' : e.type === 'character.announced' ? 'NEW' : 'SOON';
			return [
				{
					id: e.id,
					tag,
					title:
						e.type === 'character.announced'
							? `${who} announced — ${p.subject ?? ''}`
							: `${who} — ${p.channelName ?? 'banner'}`,
					detail: `Zenless Zone Zero${p.startAt || p.endAt ? ` · ${p.startAt ? new Date(p.startAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'with the update'} → ${p.endAt ? new Date(p.endAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '?'}` : ''}`,
					at: e.createdAt,
				},
			];
		})
		.slice(0, 5);

	const channels = await readChannels(readSettings(pid));
	const health = db.select().from(t.sourceHealth).all();
	return {
		title: 'Overview',
		day,
		hoyolab:
			db
				.select({ id: t.accounts.id })
				.from(t.accounts)
				.where(and(eq(t.accounts.profileId, pid), eq(t.accounts.provider, 'hoyolab')))
				.get() !== undefined,
		zzz,
		checkins: checkins.map((c) => ({
			game: c.game,
			ok: c.result === 'claimed' || c.result === 'already_claimed',
			result: c.result,
		})),
		codesToday,
		streak,
		alerts,
		channels: {
			discord: Boolean(channels.discordWebhook || process.env.DISCORD_WEBHOOK_URL),
			email: Boolean(channels.email || process.env.ALERT_EMAIL_TO),
		},
		sources: SOURCES.map(([id, label]) => ({
			label,
			lastOk: health.find((h) => h.source === id)?.lastOk ?? null,
		})),
	};
};
