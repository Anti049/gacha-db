// Patch Timeline (mockup ZZZ-Patch-Timeline.dc.html): the last few versions and the next one on one line —
// new agents (from each agent's release version), banners split into the version's two phases, events
// and new modes — then the current version in detail. Past versions are rebuilt from what is stored; the
// next one comes from announcements (and beta kits only if the profile opted in).

import { getDb, t } from '@gp/db';
import { and, eq } from 'drizzle-orm';
import { readSettings } from '#lib/server/cache.ts';
import type { PageServerLoad } from './$types';

/** "3.4" → 3.4 for sorting; "3.10" stays after "3.9". */
const key = (v: string) =>
	v
		.split('.')
		.map((n) => n.padStart(3, '0'))
		.join('.');
/** "Version 3.4 \"The Finality…\"" or "3.4" → "3.4" (kit versions carry the version's full name). */
const ver = (v: string | null | undefined) => v?.match(/\d+\.\d+/)?.[0] ?? null;
/** A version's length when the next one's date is unknown (ZZZ versions run about 6 weeks). */
const SPAN = 42 * 86_400_000;

export const load: PageServerLoad = ({ params, locals }) => {
	const db = getDb();
	const game = params.game;
	const beta = readSettings(locals.profileId).beta === true;
	const chars = db
		.select()
		.from(t.characters)
		.where(eq(t.characters.game, game))
		.all()
		.map((c) => ({ ...c, v: ver(c.kit?.version) }));
	const dated = new Map(
		db
			.select()
			.from(t.versions)
			.where(eq(t.versions.game, game))
			.all()
			.map((v) => [v.version, v.updateAt]),
	);
	const all = [...new Set([...chars.map((c) => c.v).filter((v): v is string => !!v), ...dated.keys()])].sort(
		(a, b) => key(a).localeCompare(key(b)),
	);
	const now = new Date().toISOString();
	// The current version: the newest one whose update date has passed (or the newest with released agents).
	const started = all.filter(
		(v) => (dated.get(v) ?? '') <= now && (dated.has(v) || chars.some((c) => c.released && c.v === v)),
	);
	const current = started[started.length - 1] ?? all[all.length - 1] ?? null;
	const idx = current ? all.indexOf(current) : -1;
	const shown = all.slice(Math.max(0, idx - 3), idx + 2);
	const banners = db.select().from(t.banners).where(eq(t.banners.game, game)).all();
	const events = db.select().from(t.events).where(eq(t.events.game, game)).all();
	const wanted = new Set(
		db
			.select({ id: t.wishlist.characterId })
			.from(t.wishlist)
			.where(
				and(
					eq(t.wishlist.profileId, locals.profileId),
					eq(t.wishlist.game, game),
					eq(t.wishlist.wanted, true),
				),
			)
			.all()
			.map((w) => w.id),
	);
	const nameOf = (id: string) => chars.find((c) => c.id === id)?.name ?? id.replace(/^name:/, '');
	const weaponName = new Map(
		db
			.select({ id: t.weapons.id, name: t.weapons.name })
			.from(t.weapons)
			.where(eq(t.weapons.game, game))
			.all()
			.map((w) => [w.id, w.name]),
	);
	const versions = shown.map((v) => {
		const start = dated.get(v) ?? null;
		const nextV = all[all.indexOf(v) + 1];
		const end =
			(nextV && dated.get(nextV)) || (start ? new Date(Date.parse(start) + SPAN).toISOString() : null);
		const mid = start && end ? new Date((Date.parse(start) + Date.parse(end)) / 2).toISOString() : null;
		const inWindow = (iso: string | null) => !!(start && end && iso && iso >= start && iso < end);
		const vb = banners.filter((b) => inWindow(b.startAt ?? start) || (!b.startAt && v === current));
		const status = v === current ? 'now' : key(v) < key(current ?? v) ? 'past' : 'next';
		const agents = chars.filter(
			(c) => c.v === v && (c.released || status !== 'past') && (beta || c.released || status === 'next'),
		);
		const phase = (b: (typeof banners)[number]) => (mid && (b.startAt ?? start ?? '') >= mid ? 2 : 1);
		const featured = (b: (typeof banners)[number]) =>
			b.featuredIds.map((id) => (b.kind === 'weapon' ? (weaponName.get(id) ?? nameOf(id)) : nameOf(id)));
		return {
			version: v,
			status,
			start,
			agents: agents.map((c) => c.name),
			reruns: [...new Set(vb.filter((b) => b.isRerun && b.kind !== 'weapon').flatMap(featured))],
			events: events.filter((e) => inWindow(e.startAt ?? e.endAt)).map((e) => e.name),
			phases: [1, 2].map((p) => ({
				phase: p,
				banners: vb
					.filter((b) => phase(b) === p)
					.map((b) => ({
						kind: b.kind,
						names: featured(b),
						channel: b.channelName,
						wanted: b.featuredIds.some((id) => wanted.has(id)),
						rerun: b.isRerun,
					})),
			})),
		};
	});
	return { title: 'Patch Timeline', versions, current, beta };
};
