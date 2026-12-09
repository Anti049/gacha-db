// Income: dated grants of pulls from synced events, recurring sources and what you hold now.
// Recurring values are estimates (from in-game reward screens as of 3.4) that each user can switch off or edit.

/** One Encrypted Master Tape costs 160 Polychromes. */
export const POLY_PER_PULL = 160;

export interface RecurringSource {
	id: string;
	label: string;
	/** Polychromes and tapes per occurrence. */
	polychrome: number;
	tapes: number;
	every: 'day' | 'week' | 'month' | 'version';
	/** Off by default when it costs money (the membership). */
	enabledByDefault: boolean;
	confidence: 'estimate' | 'official';
	note: string;
}

/** ZZZ's regular income. Edit the numbers in Settings → Income if your reward screens differ. */
export const ZZZ_RECURRING: RecurringSource[] = [
	{
		id: 'daily',
		label: 'Daily Engagement',
		polychrome: 60,
		tapes: 0,
		every: 'day',
		enabledByDefault: true,
		confidence: 'estimate',
		note: 'Engagement 400/400 each day',
	},
	{
		id: 'membership',
		label: 'Inter-Knot Membership',
		polychrome: 90,
		tapes: 0,
		every: 'day',
		enabledByDefault: false,
		confidence: 'estimate',
		note: 'Paid monthly pass',
	},
	{
		id: 'shop',
		label: 'Residual Signal shop tapes',
		polychrome: 0,
		tapes: 5,
		every: 'month',
		enabledByDefault: true,
		confidence: 'estimate',
		note: 'Monthly Encrypted Master Tapes from the shop',
	},
	{
		id: 'endgame',
		label: 'Shiyu Defense + Deadly Assault',
		polychrome: 1100,
		tapes: 0,
		every: 'month',
		enabledByDefault: true,
		confidence: 'estimate',
		note: 'Full clears, both modes',
	},
	{
		id: 'weekly',
		label: 'Ridu Weekly and Hollow Zero',
		polychrome: 120,
		tapes: 0,
		every: 'week',
		enabledByDefault: true,
		confidence: 'estimate',
		note: 'Weekly activity rewards',
	},
	{
		id: 'version',
		label: 'Version update compensation',
		polychrome: 600,
		tapes: 0,
		every: 'version',
		enabledByDefault: true,
		confidence: 'estimate',
		note: 'Maintenance and issue-fix mail',
	},
];

export interface Grant {
	at: string;
	pulls: number;
	label: string;
	confidence: string;
}

const DAY = 86_400_000;

/**
 * Every grant between `from` and `to`. Events count on their end date; recurring sources on each occurrence;
 * version compensation on each listed version update time.
 */
export function incomeGrants(opts: {
	from: Date;
	to: Date;
	recurring: RecurringSource[];
	enabled: Set<string>;
	events: { name: string; endAt: string; amount: number; confidence: string }[];
	versionUpdates?: string[];
}): Grant[] {
	const out: Grant[] = [];
	const inRange = (t: number) => t > opts.from.getTime() && t <= opts.to.getTime();
	for (const e of opts.events) {
		const t = Date.parse(e.endAt);
		if (inRange(t) && e.amount > 0)
			out.push({ at: e.endAt, pulls: e.amount / POLY_PER_PULL, label: e.name, confidence: e.confidence });
	}
	for (const s of opts.recurring) {
		if (!opts.enabled.has(s.id)) continue;
		const pulls = s.polychrome / POLY_PER_PULL + s.tapes;
		if (s.every === 'version') {
			for (const v of opts.versionUpdates ?? [])
				if (inRange(Date.parse(v))) out.push({ at: v, pulls, label: s.label, confidence: s.confidence });
			continue;
		}
		const step = s.every === 'day' ? DAY : s.every === 'week' ? 7 * DAY : 0;
		if (step) {
			for (let t = opts.from.getTime() + step; t <= opts.to.getTime(); t += step)
				out.push({ at: new Date(t).toISOString(), pulls, label: s.label, confidence: s.confidence });
		} else {
			// Monthly: the 1st of each month.
			const d = new Date(Date.UTC(opts.from.getUTCFullYear(), opts.from.getUTCMonth() + 1, 1));
			for (; d <= opts.to; d.setUTCMonth(d.getUTCMonth() + 1))
				out.push({ at: d.toISOString(), pulls, label: s.label, confidence: s.confidence });
		}
	}
	return out.sort((a, b) => a.at.localeCompare(b.at));
}

/** Pulls you hold now: Polychromes / 160 + Encrypted Master Tapes. */
export const pullsOnHand = (polychrome: number, tapes: number) =>
	Math.floor(polychrome / POLY_PER_PULL) + tapes;
