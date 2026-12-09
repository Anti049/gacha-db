// The notifier subscriber (Phase 7.1): domain event → which profiles care → one Alert each → channels from
// the profile's alert rules → skip if already sent (sent_alerts) → send → record. Restarts and re-syncs
// never repeat an alert.
import { type Db, t } from '@gp/db';
import { open } from '@gp/db/secrets';
import { DAILIES_GAMES } from '@gp/server';
import { and, eq, inArray } from 'drizzle-orm';
import type { DomainEvent } from '../events';
import { logError } from '../log';
import { sendDiscord, sendEmail, sendPush } from './channels';
import { publishAlert } from './mqtt';
import { ALERT_TYPES, type Alert, type AlertType, type Channel } from './types';

const base = () => process.env.PUBLIC_BASE_URL ?? 'http://localhost:5173';

export interface Routed {
	profileId: number;
	alert: Alert;
	/** Part of the dedupe key: the same subject can alert again in a new status (soon → live → ending). */
	status: string;
}

/** Profiles that want any of these characters. */
function wanting(db: Db, ids: string[]): number[] {
	if (!ids.length) return [];
	return [
		...new Set(
			db
				.select({ p: t.wishlist.profileId })
				.from(t.wishlist)
				.where(and(inArray(t.wishlist.characterId, ids), eq(t.wishlist.wanted, true)))
				.all()
				.map((r) => r.p),
		),
	];
}
const allProfiles = (db: Db) =>
	db
		.select({ id: t.profiles.id })
		.from(t.profiles)
		.all()
		.map((p) => p.id);
/**
 * Profiles that hear admin alerts: every profile owned by an admin user, or every profile while no users
 * exist yet (before anyone has signed in).
 */
export function adminProfiles(db: Db): number[] {
	const admins = db
		.select({ id: t.users.id })
		.from(t.users)
		.where(eq(t.users.role, 'admin'))
		.all()
		.map((u) => u.id);
	if (!db.select({ id: t.users.id }).from(t.users).get()) return allProfiles(db);
	if (!admins.length) return [];
	return db
		.select({ id: t.profiles.id })
		.from(t.profiles)
		.where(inArray(t.profiles.ownerUserId, admins))
		.all()
		.map((r) => r.id);
}
const gameName = (id: string) => DAILIES_GAMES.find((g) => g.id === id)?.name ?? id;
const names = (db: Db, ids: string[]) =>
	ids.map(
		(id) =>
			db.select({ name: t.characters.name }).from(t.characters).where(eq(t.characters.id, id)).get()?.name ??
			db.select({ name: t.weapons.name }).from(t.weapons).where(eq(t.weapons.id, id)).get()?.name ??
			id.replace(/^name:/, ''),
	);
/** { imageUrl } for a character's icon, or nothing. Icons are served by the app from DATA_DIR/icons; left
 *  out when PUBLIC_BASE_URL is unset (a LAN-only app Discord cannot reach). */
const icon = (db: Db, id: string | undefined): { imageUrl?: string } => {
	const c = id
		? db.select({ id: t.characters.id }).from(t.characters).where(eq(t.characters.id, id)).get()
		: undefined;
	return c && process.env.PUBLIC_BASE_URL ? { imageUrl: `${base()}/icons/zzz/characters/${c.id}.png` } : {};
};
const fmt = (iso: unknown) =>
	typeof iso === 'string' ? new Date(iso).toUTCString().slice(0, 22) : 'after the version update';

/** Turns one domain event into the alerts it causes. Pure apart from reading the database. */
export function route(db: Db, e: DomainEvent): Routed[] {
	const p = e.payload as Record<string, unknown>;
	const at = e.createdAt;
	const out: Routed[] = [];
	const add = (
		profiles: number[],
		type: AlertType,
		subject: string,
		status: string,
		title: string,
		body: string,
		extra: Partial<Alert> = {},
	) => {
		for (const profileId of profiles)
			out.push({ profileId, status, alert: { type, subject, title, body, at, ...extra } });
	};
	switch (e.type) {
		case 'character.announced': {
			const name = String(p.name ?? '');
			const c = name
				? db.select({ id: t.characters.id }).from(t.characters).where(eq(t.characters.name, name)).get()
				: undefined;
			if (c)
				add(
					wanting(db, [c.id]),
					'wanted.announced',
					c.id,
					'announced',
					`${name} announced`,
					String(p.subject ?? ''),
					{ url: `${base()}/zzz/agent/${c.id}`, ...icon(db, c.id) },
				);
			break;
		}
		case 'banner.scheduled':
		case 'banner.soon':
		case 'banner.live':
		case 'banner.ending': {
			const featured = (p.featuredIds as string[] | undefined) ?? [];
			let profiles = wanting(db, featured);
			// "Ends in 2 days" only matters while you still do not own the agent.
			if (e.type === 'banner.ending')
				profiles = profiles.filter((pid) =>
					featured.some(
						(id) =>
							!db
								.select()
								.from(t.roster)
								.where(and(eq(t.roster.profileId, pid), eq(t.roster.characterId, id)))
								.get(),
					),
				);
			const who = names(db, featured).join(', ');
			const type = e.type === 'banner.scheduled' ? 'wanted.scheduled' : (e.type as AlertType);
			const title = {
				'banner.scheduled': `${who}: banner scheduled`,
				'banner.soon': `${who} in 3 days`,
				'banner.live': `${who} is live`,
				'banner.ending': `${who}: 2 days left`,
			}[e.type];
			add(
				profiles,
				type,
				String(p.id),
				e.type.split('.')[1] ?? e.type,
				title,
				`${p.channelName ?? ''} · ${fmt(p.startAt)} – ${fmt(p.endAt)}`,
				{ url: `${base()}/zzz/pulls`, ...icon(db, featured[0]) },
			);
			break;
		}
		case 'event.ending': {
			const ev = db
				.select()
				.from(t.events)
				.where(eq(t.events.id, String(p.id)))
				.get();
			if (ev?.currencyAmount)
				add(
					allProfiles(db),
					'event.ending',
					ev.id,
					'ending',
					`${ev.name}: 2 days left`,
					`${ev.currencyAmount} Polychrome-worth of rewards still to claim.`,
					{ url: `${base()}/zzz/today` },
				);
			break;
		}
		case 'code.new':
			add(
				allProfiles(db),
				'code.new',
				String(p.code),
				'new',
				`New code: ${p.code}`,
				String(p.rewards ?? ''),
				{ url: `${base()}/zzz/today` },
			);
			break;
		case 'code.redeemed':
			add(
				[Number(p.profileId)],
				'code.redeemed',
				String(p.code),
				'redeemed',
				`Redeemed ${p.code}`,
				'Auto-redeem claimed it on your account.',
			);
			break;
		case 'checkin.failed':
			add(
				[Number(p.profileId)],
				'checkin.failed',
				`${p.game}:${p.day}`,
				String(p.result),
				`Check-in failed (${p.game})`,
				p.result === 'captcha_required'
					? 'HoYoLAB wants a captcha today: claim it once on the HoYoLAB site.'
					: `Result: ${p.result}`,
			);
			break;
		case 'battery.full':
			add(
				[Number(p.profileId)],
				'battery.full',
				String(p.id),
				'full',
				'Battery Charge is full',
				`${p.current}/${p.max}: spend it before it caps.`,
				{ url: `${base()}/zzz/today` },
			);
			break;
		case 'endgame.uncleared':
			add(
				[Number(p.profileId)],
				'endgame.uncleared',
				String(p.id),
				'uncleared',
				`${p.mode === 'shiyu' ? 'Shiyu Defense' : 'Deadly Assault'} not cleared`,
				`It resets ${fmt(p.endAt)}. Your best teams for it are on the Endgame page.`,
				{ url: `${base()}/zzz/endgame` },
			);
			break;
		case 'account.reauth':
			add(
				[Number(p.profileId)],
				'account.reauth',
				String(p.accountId),
				'reauth',
				'Sign in to HoYoLAB again',
				`Your ${p.game} account ${p.uid} was signed out. Link it again on the Accounts page.`,
				{ url: `${base()}/accounts` },
			);
			break;
		// Admin alerts (Phase 8.10 and 9.3): only admins hear about sources, gaps and reviews.
		case 'source.failed':
			add(
				adminProfiles(db),
				'admin.source.failed',
				String(p.source),
				`failed:${p.failures ?? 3}`,
				`Source failing: ${p.source}`,
				`Failed ${p.failures ?? 3} runs in a row. Last error: ${p.error ?? 'unknown'}. The app keeps its last good data.`,
				{ url: `${base()}/admin` },
			);
			break;
		case 'source.recovered':
			add(
				adminProfiles(db),
				'admin.source.recovered',
				String(p.source),
				`ok:${at.slice(0, 13)}`,
				`Source working again: ${p.source}`,
				'The last run succeeded.',
				{ url: `${base()}/admin` },
			);
			break;
		case 'data.gap':
			add(
				adminProfiles(db),
				'admin.data.gap',
				String(p.key),
				'open',
				`Missing data: ${p.kind}${p.entityId ? ` ${p.entityId}` : ''}`,
				String(p.reason ?? ''),
				{ url: `${base()}/admin` },
			);
			break;
		case 'manual.superseded':
			add(
				adminProfiles(db),
				'admin.manual.superseded',
				`${p.kind}:${p.entityId}`,
				`superseded:${at}`,
				`A source now has ${p.kind} ${p.entityId}`,
				p.matched
					? 'Your fallback was retired; the synced values match what you entered.'
					: 'Your fallback was retired; the synced values differ from what you entered. Check them.',
				{ url: `${base()}/admin` },
			);
			break;
		case 'rule.proposed':
			add(
				adminProfiles(db),
				'admin.rule.proposed',
				`${p.characterId}:${at.slice(0, 10)}`,
				'proposed',
				`New rule proposals: ${p.name ?? p.characterId}`,
				`${p.count} proposal(s) to review on the Team Builder.`,
				{ url: `${base()}/zzz/team` },
			);
			break;
		// gacha-dailies (Phase 9B.5): failures carry the first screenshot as an attachment on Discord and
		// email; the screenshot can show the UID, so these go to admins only.
		case 'dailies.game.failed': {
			const shots = (p.screenshots as string[] | undefined) ?? [];
			add(
				adminProfiles(db),
				'admin.dailies.failed',
				`${p.runId}:${p.game}`,
				'failed',
				`In-game dailies failed: ${gameName(String(p.game))}`,
				String(p.error ?? 'No error text.'),
				{
					url: `${base()}/admin/automation`,
					...(shots[0]
						? { attachment: { kind: 'dailies-screenshot' as const, runId: String(p.runId), name: shots[0] } }
						: {}),
				},
			);
			break;
		}
		case 'dailies.run.finished': {
			const games =
				(p.games as { game: string; result: string; durationS: number | null }[] | undefined) ?? [];
			// A run that ended without the VM ever coming up is its own alert, since every game "failed".
			if (/vm/i.test(String(p.error ?? '')))
				add(
					adminProfiles(db),
					'admin.dailies.vm',
					String(p.runId),
					'vm',
					'The dailies VM did not start',
					String(p.error),
					{ url: `${base()}/admin/automation` },
				);
			else
				add(
					adminProfiles(db),
					'admin.dailies.finished',
					String(p.runId),
					String(p.result),
					`In-game dailies ${p.result === 'ok' ? 'done' : String(p.result)}`,
					games
						.map(
							(g) =>
								`${gameName(g.game)}: ${g.result}${g.durationS ? ` in ${Math.round(g.durationS / 60)} min` : ''}`,
						)
						.join('\n') || 'No games ran.',
					{ url: `${base()}/admin/automation` },
				);
			break;
		}
		case 'dailies.run.overdue':
			add(
				adminProfiles(db),
				'admin.dailies.overdue',
				String(p.runId),
				'overdue',
				'In-game dailies are taking too long',
				`Running for ${p.minutes} minutes${p.game ? ` (now on ${gameName(String(p.game))}${p.step ? `, ${p.step}` : ''})` : ''}. Stop it from the Automation page if it is stuck.`,
				{ url: `${base()}/admin/automation` },
			);
			break;
		case 'source.down':
			add(
				allProfiles(db),
				'source.down',
				String(p.source),
				String(p.since ?? 'down'),
				`Data source down: ${p.source}`,
				`Failing for over 24 hours. Last error: ${p.error ?? 'unknown'}`,
				{ url: `${base()}/settings` },
			);
			break;
		default:
			break;
	}
	return out;
}

/** Channel setup a profile stored on the Settings page (sealed), with .env fallbacks. */
export interface ChannelConfig {
	discordWebhook?: string;
	email?: string;
	/** Admin alerts can go to a different Discord channel. */
	adminDiscordWebhook?: string;
}
export async function channelConfig(db: Db, profileId: number): Promise<ChannelConfig & { mqtt: boolean }> {
	const s = (db.select().from(t.profiles).where(eq(t.profiles.id, profileId)).get()?.settings ??
		{}) as Record<string, unknown>;
	const sealed: ChannelConfig =
		typeof s.alertChannels === 'string'
			? await open<ChannelConfig>(Buffer.from(s.alertChannels, 'base64')).catch(() => ({}))
			: {};
	// The profile's own settings win; .env gives defaults for a single-user install.
	const discordWebhook = sealed.discordWebhook || process.env.DISCORD_WEBHOOK_URL;
	const email = sealed.email || process.env.ALERT_EMAIL_TO;
	return {
		...(discordWebhook ? { discordWebhook } : {}),
		...(sealed.adminDiscordWebhook ? { adminDiscordWebhook: sealed.adminDiscordWebhook } : {}),
		...(email ? { email } : {}),
		mqtt: s.mqtt === true,
	};
}

/** Channels the profile chose for a type (its alert_rules row), else the type's defaults. */
export function channelsFor(db: Db, profileId: number, type: AlertType): Channel[] {
	const rule = db
		.select()
		.from(t.alertRules)
		.where(and(eq(t.alertRules.profileId, profileId), eq(t.alertRules.eventType, type)))
		.get();
	if (rule) return rule.enabled ? (rule.channels as Channel[]) : [];
	return [...ALERT_TYPES[type].channels];
}

/**
 * Sends one routed alert on its channels unless already sent. Returns the channels that delivered.
 * `test` sends on the given channels, ignores the rules and the dedupe, and records nothing.
 */
export async function deliver(db: Db, r: Routed, test?: { channels: Channel[] }): Promise<Channel[]> {
	const key = `${r.profileId}:${r.alert.type}:${r.alert.subject}:${r.status}`;
	if (!test && db.select().from(t.sentAlerts).where(eq(t.sentAlerts.key, key)).get()) return [];
	const cfg = await channelConfig(db, r.profileId);
	const sent: Channel[] = [];
	for (const ch of test?.channels ?? channelsFor(db, r.profileId, r.alert.type)) {
		try {
			const webhook = r.alert.type.startsWith('admin.')
				? (cfg.adminDiscordWebhook ?? cfg.discordWebhook)
				: cfg.discordWebhook;
			if (ch === 'discord' && webhook) await sendDiscord(webhook, r.alert);
			else if (ch === 'email' && cfg.email) await sendEmail(cfg.email, r.alert);
			else if (ch === 'push') {
				// Counts as sent only if at least one subscribed browser took it.
				let delivered = 0;
				for (const sub of db
					.select()
					.from(t.pushSubscriptions)
					.where(eq(t.pushSubscriptions.profileId, r.profileId))
					.all()) {
					if (
						(await sendPush(
							{ endpoint: sub.endpoint, keys: sub.keys as { p256dh: string; auth: string } },
							r.alert,
						)) === 'gone'
					)
						db.delete(t.pushSubscriptions).where(eq(t.pushSubscriptions.id, sub.id)).run();
					else delivered++;
				}
				if (!delivered) continue;
			} else if (ch === 'mqtt' && cfg.mqtt) publishAlert(r.profileId, r.alert);
			else continue;
			sent.push(ch);
		} catch (e) {
			logError(`alert ${key} via ${ch}`, e);
		}
	}
	// The apps' delivery (Phase 12B): when the profile has an installed app, it shows the alert as a system
	// notification (it polls /api/app/alerts). Admin alerts stay on Discord/email; tests are not stored.
	if (!test && !r.alert.type.startsWith('admin.')) {
		const hasApp = db
			.select({ id: t.devices.id })
			.from(t.devices)
			.where(eq(t.devices.profileId, r.profileId))
			.get();
		if (hasApp)
			db.insert(t.appAlerts)
				.values({
					profileId: r.profileId,
					type: r.alert.type,
					title: r.alert.title,
					body: r.alert.body,
					url: r.alert.url ?? null,
				})
				.run();
	}
	// Record even when no channel is configured, so setting one up later does not flood old alerts.
	if (!test)
		db.insert(t.sentAlerts).values({ key, sentAt: new Date().toISOString() }).onConflictDoNothing().run();
	return sent;
}

/** The event-loop subscriber. Channel errors are logged inside deliver, so one bad webhook never blocks events. */
export function notifier(db: Db) {
	return {
		name: 'notifier',
		handle: async (e: DomainEvent) => {
			for (const r of route(db, e)) await deliver(db, r);
		},
	};
}
