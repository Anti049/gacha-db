// Home Assistant over MQTT: discovery configs on start (so HA creates the sensors itself), states after the
// jobs that change them, and every alert on gacha/<profile>/alert for automations. Off without MQTT_URL.
import { type Db, t } from '@gp/db';
import { and, eq, gt } from 'drizzle-orm';
import mqtt from 'mqtt';
import type { Alert } from './types';

let client: mqtt.MqttClient | undefined;
const connect = () => {
	if (!process.env.MQTT_URL) return undefined;
	client ??= mqtt.connect(process.env.MQTT_URL, {
		clientId: 'gacha-planner-worker',
		reconnectPeriod: 30_000,
	});
	return client;
};

const SENSORS = [
	{
		kind: 'sensor',
		id: 'gacha_zzz_battery',
		name: 'ZZZ Battery',
		key: 'battery',
		unit: '',
		icon: 'mdi:battery-charging',
	},
	{
		kind: 'sensor',
		id: 'gacha_zzz_pity',
		name: 'ZZZ agent pity',
		key: 'pity',
		unit: 'pulls',
		icon: 'mdi:counter',
	},
	{
		kind: 'binary_sensor',
		id: 'gacha_zzz_checkin',
		name: 'ZZZ checked in today',
		key: 'checkin',
		unit: '',
		icon: 'mdi:calendar-check',
	},
	{
		kind: 'sensor',
		id: 'gacha_next_wanted',
		name: 'Next wanted banner',
		key: 'next_wanted',
		unit: '',
		icon: 'mdi:star',
	},
] as const;

/** Publishes discovery configs for each profile (retained, so HA picks them up after its own restart). */
export function publishDiscovery(db: Db) {
	const c = connect();
	if (!c) return 0;
	let n = 0;
	for (const p of db.select({ id: t.profiles.id, name: t.profiles.name }).from(t.profiles).all())
		for (const s of SENSORS) {
			const uid = `${s.id}_${p.id}`;
			const config = {
				name: `${s.name} (${p.name})`,
				unique_id: uid,
				state_topic: `gacha/${p.id}/${s.key}/state`,
				...(s.kind === 'binary_sensor' ? { payload_on: 'ON', payload_off: 'OFF' } : {}),
				...(s.key === 'next_wanted' ? { json_attributes_topic: `gacha/${p.id}/${s.key}/attributes` } : {}),
				...(s.unit ? { unit_of_measurement: s.unit } : {}),
				icon: s.icon,
			};
			c.publish(`homeassistant/${s.kind}/${uid}/config`, JSON.stringify(config), { retain: true });
			n++;
		}
	return n;
}

/** Publishes the current state of every sensor for every profile. */
export function publishStates(db: Db) {
	const c = connect();
	if (!c) return;
	const now = new Date().toISOString();
	const day = new Date(Date.now() + Number(process.env.GP_SERVER_UTC_OFFSET ?? -5) * 3600_000)
		.toISOString()
		.slice(0, 10);
	for (const p of db.select({ id: t.profiles.id }).from(t.profiles).all()) {
		const acc = db
			.select()
			.from(t.accounts)
			.where(and(eq(t.accounts.profileId, p.id), eq(t.accounts.game, 'zzz')))
			.get();
		const state = (kind: string) =>
			(acc
				? db
						.select()
						.from(t.accountState)
						.where(and(eq(t.accountState.accountId, acc.id), eq(t.accountState.kind, kind)))
						.get()?.data
				: undefined) as Record<string, unknown> | undefined;
		const battery = (state('notes')?.battery as { current?: number } | undefined)?.current;
		const pity = (state('gacha')?.pity as { agent?: { pity?: number } } | undefined)?.agent?.pity;
		const checkin = db
			.select()
			.from(t.checkins)
			.where(and(eq(t.checkins.profileId, p.id), eq(t.checkins.day, day)))
			.get();
		const wanted = new Set(
			db
				.select()
				.from(t.wishlist)
				.where(and(eq(t.wishlist.profileId, p.id), eq(t.wishlist.wanted, true)))
				.all()
				.map((w) => w.characterId),
		);
		const next = db
			.select()
			.from(t.banners)
			.where(gt(t.banners.endAt, now))
			.all()
			.filter((b) => b.featuredIds.some((id) => wanted.has(id)))
			.sort((a, b) => (a.startAt ?? '').localeCompare(b.startAt ?? ''))[0];
		if (battery !== undefined) c.publish(`gacha/${p.id}/battery/state`, String(battery), { retain: true });
		if (pity !== undefined) c.publish(`gacha/${p.id}/pity/state`, String(pity), { retain: true });
		c.publish(
			`gacha/${p.id}/checkin/state`,
			checkin && ['claimed', 'already_claimed'].includes(checkin.result) ? 'ON' : 'OFF',
			{ retain: true },
		);
		c.publish(`gacha/${p.id}/next_wanted/state`, next ? (next.startAt ?? next.endAt).slice(0, 10) : 'none', {
			retain: true,
		});
		if (next)
			c.publish(
				`gacha/${p.id}/next_wanted/attributes`,
				JSON.stringify({ channel: next.channelName, featured: next.featuredIds, ends: next.endAt }),
				{ retain: true },
			);
	}
}

export function publishAlert(profileId: number, a: Alert) {
	connect()?.publish(`gacha/${profileId}/alert`, JSON.stringify(a));
}
