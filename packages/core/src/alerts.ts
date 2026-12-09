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

/**
 * Every alert the notifier can send: the label and hint Settings shows (wording from the Settings mockup)
 * and the default channels (Phase 7.1). Listed in the order Settings shows them.
 */
export const ALERT_TYPES = {
	'wanted.announced': {
		label: 'Wanted agent announced',
		hint: 'As soon as an “Agent Record” or channel notice names them',
		channels: ['discord', 'email', 'push'],
	},
	'wanted.scheduled': {
		label: 'Wanted agent banner scheduled',
		hint: 'When the channel notice gives the banner its dates',
		channels: ['discord', 'email'],
	},
	'banner.soon': {
		label: '3 days before a wanted banner',
		hint: 'With the pull forecast and earn-it checklist',
		channels: ['discord', 'push'],
	},
	'banner.live': { label: 'Wanted banner is live', hint: '', channels: ['discord', 'push'] },
	'banner.ending': {
		label: '2 days before a wanted banner ends',
		hint: 'Mentions any checklist items left',
		channels: ['discord', 'push'],
	},
	'endgame.uncleared': {
		label: 'Shiyu Defense or Deadly Assault not cleared',
		hint: 'The day before reset · needs HoYoLAB sign-in',
		channels: ['discord', 'push'],
	},
	'battery.full': { label: 'Battery full', hint: 'Needs HoYoLAB sign-in', channels: [] },
	'code.new': {
		label: 'New redemption codes',
		hint: 'Includes whether auto-redeem worked',
		channels: ['discord'],
	},
	'code.redeemed': {
		label: 'Code redeemed automatically',
		hint: 'One message per code on each linked account',
		channels: [],
	},
	'event.ending': {
		label: 'Event with Polychromes ends in 2 days',
		hint: 'Only events whose rewards include Polychromes',
		channels: ['push'],
	},
	'checkin.failed': {
		label: 'Check-in failed or missed',
		hint: 'Usually means the HoYoLAB session expired',
		channels: ['discord', 'email'],
	},
	'account.reauth': {
		label: 'HoYoLAB sign-in expired',
		hint: 'Link the account again on Accounts & imports',
		channels: ['discord', 'email'],
	},
	'source.down': {
		label: 'Data source down for 24 hours',
		hint: 'Plans keep using the last good data meanwhile',
		channels: ['email'],
	},
	// Admin alerts (Phase 8.10): sent only to profiles owned by admins (to every profile before sign-in
	// exists), through the admin Discord webhook when one is set.
	'admin.source.failed': {
		label: 'Source failing',
		hint: 'After 3 failed runs in a row, and again after 24 hours down',
		channels: ['discord', 'email'],
	},
	'admin.data.gap': {
		label: 'Data needs a fallback',
		hint: 'Missing banner start, event amount, icon or kit text — with a link to the pre-filled form',
		channels: ['discord'],
	},
	'admin.source.recovered': {
		label: 'Source recovered',
		hint: 'Lists the fallbacks it may now replace',
		channels: ['discord'],
	},
	'admin.manual.superseded': {
		label: 'Manual value superseded',
		hint: 'Says whether your value matched the synced one',
		channels: ['discord'],
	},
	// Phase 9.3: optional, off by default (no channels until you pick some in Settings).
	'admin.rule.proposed': {
		label: 'AI proposed team rules',
		hint: 'Waiting in the Team Builder’s rule review',
		channels: [],
	},
	// gacha-dailies (Phase 9B.5).
	'admin.dailies.failed': {
		label: 'In-game dailies failed',
		hint: 'With the VM’s screenshot from the moment it stopped',
		channels: ['discord', 'email'],
	},
	'admin.dailies.vm': {
		label: 'Dailies VM did not start',
		hint: 'Nothing ran; check the VM host',
		channels: ['discord', 'email'],
	},
	'admin.dailies.overdue': {
		label: 'In-game dailies running too long',
		hint: 'Past every game’s timeout',
		channels: ['discord'],
	},
	'admin.dailies.finished': {
		label: 'In-game dailies summary',
		hint: 'Each game’s result after every run',
		channels: [],
	},
} as const satisfies Record<string, { label: string; hint: string; channels: Channel[] }>;
export type AlertType = keyof typeof ALERT_TYPES;
