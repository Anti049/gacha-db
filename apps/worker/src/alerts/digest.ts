// Weekly digest (Sunday 18:00): one email per profile with next week's banners and your odds, events ending,
// currency gained this week, check-in streak, new codes, meta changes for agents you own and pull priority.
import { cachedPatch } from '@gp/ai';
import { type Db, t } from '@gp/db';
import { and, eq, gt, gte, lte } from 'drizzle-orm';
import { sendEmail } from './channels';
import { channelConfig } from './notifier';

const DAY = 86_400_000;

export function digestText(db: Db, profileId: number, now = new Date()): { title: string; body: string } {
	const iso = now.toISOString();
	const nextWeek = new Date(now.getTime() + 7 * DAY).toISOString();
	const lastWeek = new Date(now.getTime() - 7 * DAY).toISOString();
	const name = (id: string) =>
		db.select({ n: t.characters.name }).from(t.characters).where(eq(t.characters.id, id)).get()?.n ??
		id.replace(/^name:/, '');
	const cache = (kind: string, key: string) =>
		db
			.select()
			.from(t.engineCache)
			.where(
				and(eq(t.engineCache.profileId, profileId), eq(t.engineCache.kind, kind), eq(t.engineCache.key, key)),
			)
			.get()?.data;
	const plan = cache('plan', 'current') as { targets?: { id: string; success: number }[] } | undefined;
	const lines: string[] = [];

	const banners = db
		.select()
		.from(t.banners)
		.where(and(gt(t.banners.endAt, iso), lte(t.banners.startAt, nextWeek)))
		.all();
	lines.push(
		'BANNERS',
		...(banners.length
			? banners.map((b) => {
					const odds = plan?.targets?.find((x) => b.featuredIds.includes(x.id));
					return `• ${b.featuredIds.map(name).join(', ')} until ${b.endAt.slice(0, 10)}${odds ? ` (your chance: ${Math.round(odds.success * 100)}%)` : ''}`;
				})
			: ['• none in the data']),
	);

	const ending = db
		.select()
		.from(t.events)
		.where(and(gt(t.events.endAt, iso), lte(t.events.endAt, nextWeek)))
		.all();
	lines.push(
		'',
		'EVENTS ENDING',
		...(ending.length
			? ending.map(
					(e) =>
						`• ${e.name}, ${e.endAt.slice(0, 10)}${e.currencyAmount ? ` (${e.currencyAmount} Polychrome-worth)` : ''}`,
				)
			: ['• none']),
	);

	const acc = db
		.select()
		.from(t.accounts)
		.where(and(eq(t.accounts.profileId, profileId), eq(t.accounts.game, 'zzz')))
		.get();
	const income = acc
		? (db
				.select()
				.from(t.accountState)
				.where(and(eq(t.accountState.accountId, acc.id), eq(t.accountState.kind, 'income')))
				.get()?.data as { polychromeBySource?: { amount: number }[] } | undefined)
		: undefined;
	// Phase 9D.4: the ledger gives last month too, so the line compares; without it, the notes' running total.
	const ledgerRows = acc
		? db
				.select()
				.from(t.ledger)
				.where(and(eq(t.ledger.accountId, acc.id), eq(t.ledger.currency, 'polychrome')))
				.all()
				.sort((a, b) => b.month.localeCompare(a.month))
		: [];
	const thisMonth = now.toISOString().slice(0, 7);
	const ledgerNow = ledgerRows.find((r) => r.month === thisMonth);
	const ledgerPrev = ledgerRows.find((r) => r.month < thisMonth);
	if (ledgerNow)
		lines.push(
			'',
			`POLYCHROME THIS MONTH: ${ledgerNow.total}${ledgerPrev ? ` (all of ${ledgerPrev.month}: ${ledgerPrev.total})` : ''}`,
		);
	else if (income?.polychromeBySource)
		lines.push('', `POLYCHROME THIS MONTH: ${income.polychromeBySource.reduce((s, x) => s + x.amount, 0)}`);

	const days = db
		.select()
		.from(t.checkins)
		.where(and(eq(t.checkins.profileId, profileId), gte(t.checkins.day, lastWeek.slice(0, 10))))
		.all();
	lines.push(
		'',
		`CHECK-IN: ${days.filter((d) => ['claimed', 'already_claimed'].includes(d.result)).length} of the last 7 days`,
	);

	const codes = db.select().from(t.codes).where(gte(t.codes.firstSeen, lastWeek)).all();
	if (codes.length) lines.push('', 'NEW CODES', ...codes.map((c) => `• ${c.code}: ${c.rewards}`));

	const owned = new Set(
		db
			.select({ id: t.roster.characterId })
			.from(t.roster)
			.where(eq(t.roster.profileId, profileId))
			.all()
			.map((r) => r.id),
	);
	const moves = db
		.select()
		.from(t.domainEvents)
		.where(and(eq(t.domainEvents.type, 'meta.changed'), gte(t.domainEvents.createdAt, lastWeek)))
		.all()
		.map((e) => e.payload as { what?: string; characterId?: string; from?: string; to?: string })
		.filter((m) => m.what === 'tier' && m.characterId && owned.has(m.characterId));
	if (moves.length)
		lines.push(
			'',
			'TIER CHANGES FOR YOUR AGENTS',
			...moves.map((m) => `• ${name(m.characterId ?? '')}: ${m.from} → ${m.to}`),
		);

	const prio = (cache('priority', 'agents') as { id: string; gain: number }[] | undefined) ?? [];
	if (prio.length)
		lines.push(
			'',
			'PULL PRIORITY',
			...prio.slice(0, 3).map((p, i) => `${i + 1}. ${name(p.id)} (+${p.gain})`),
		);

	// Phase 9.7: this week's patch impact, when AI wrote one (labelled, since a model wrote it).
	const patch = cachedPatch(db, profileId);
	if (patch && patch.createdAt >= lastWeek)
		lines.push('', `WHAT ${patch.version} MEANS FOR YOU (AI summary)`, patch.markdown.replace(/\*\*/g, ''));

	return { title: `Your gacha week · ${now.toISOString().slice(0, 10)}`, body: lines.join('\n') };
}

/** The digest job: emails every profile that has an address. */
export async function digestJob(db: Db) {
	let sent = 0;
	for (const p of db.select({ id: t.profiles.id, settings: t.profiles.settings }).from(t.profiles).all()) {
		// Settings → "Weekly digest" off for this profile.
		if ((p.settings as { digest?: boolean } | null)?.digest === false) continue;
		const cfg = await channelConfig(db, p.id);
		if (!cfg.email) continue;
		const { title, body } = digestText(db, p.id);
		await sendEmail(cfg.email, {
			type: 'source.down',
			subject: 'digest',
			title,
			body,
			at: new Date().toISOString(),
			url: `${process.env.PUBLIC_BASE_URL ?? ''}/zzz`,
		});
		sent++;
	}
	return { sent };
}
