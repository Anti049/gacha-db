// Alert types, their default channels, and the shape every channel sends. Shared by the worker's notifier
// and the web app's Settings → Alerts card.

export type Channel = 'discord' | 'email' | 'push' | 'mqtt';
export const CHANNELS: Channel[] = ['discord', 'email', 'push', 'mqtt'];

export interface Alert {
	type: AlertType;
	subject: string; // the thing it is about: character id, banner id, code…
	title: string;
	body: string;
	url?: string;
	imageUrl?: string;
	/** A file the channel attaches when it can (Discord, email): a gacha-dailies failure screenshot. */
	attachment?: { kind: 'dailies-screenshot'; runId: string; name: string };
	at: string;
}

/** Every alert the notifier can send, with its label for Settings and its default channels (Phase 7.1). */
export const ALERT_TYPES = {
	'wanted.announced': { label: 'Wanted agent announced', channels: ['discord', 'email', 'push'] },
	'wanted.scheduled': { label: 'Wanted agent banner scheduled', channels: ['discord', 'email'] },
	'banner.soon': { label: 'Banner starts in 3 days', channels: ['discord', 'push'] },
	'banner.live': { label: 'Banner live now', channels: ['discord', 'push'] },
	'banner.ending': { label: 'Banner ends in 2 days (not yet pulled)', channels: ['discord', 'push'] },
	'event.ending': { label: 'Event with currency ends in 2 days', channels: ['push'] },
	'code.new': { label: 'New redemption code', channels: ['discord'] },
	'code.redeemed': { label: 'Code redeemed automatically', channels: ['discord'] },
	'checkin.failed': { label: 'Check-in failed or needs a captcha', channels: ['discord', 'email'] },
	'account.reauth': { label: 'Account needs sign-in again', channels: ['discord', 'email'] },
	'source.down': { label: 'Data source broken for 24 h', channels: ['email'] },
	// Admin alerts (Phase 8.10): sent only to profiles owned by admins (to every profile before sign-in
	// exists), through the admin Discord webhook when one is set.
	'admin.source.failed': { label: 'Admin: a source failed 3 runs in a row', channels: ['discord', 'email'] },
	'admin.source.recovered': { label: 'Admin: a failing source works again', channels: ['discord'] },
	'admin.data.gap': { label: 'Admin: data is missing', channels: ['discord'] },
	'admin.manual.superseded': { label: 'Admin: a source replaced a manual entry', channels: ['discord'] },
	// Phase 9.3: optional, off by default (no channels until you pick some in Settings).
	'admin.rule.proposed': { label: 'Admin: AI proposed team rules to review', channels: [] },
	// gacha-dailies (Phase 9B.5).
	'admin.dailies.failed': {
		label: 'Admin: in-game dailies failed (with screenshot)',
		channels: ['discord', 'email'],
	},
	'admin.dailies.vm': { label: 'Admin: the dailies VM did not start', channels: ['discord', 'email'] },
	'admin.dailies.overdue': {
		label: 'Admin: in-game dailies still running past their timeout',
		channels: ['discord'],
	},
	'admin.dailies.finished': { label: 'Admin: in-game dailies summary', channels: [] },
} as const satisfies Record<string, { label: string; channels: Channel[] }>;
export type AlertType = keyof typeof ALERT_TYPES;
