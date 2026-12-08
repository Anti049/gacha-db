[← Phase 6 — Web app (SvelteKit 3, themed per game)](08-phase-6-web-app.md) · [Contents](README.md) · [Phase 8 — App sign-in, profiles, security and admin data entry →](10-phase-8-app-sign-in-profiles-security.md)

# Phase 7 — Notifications and the weekly digest

**On this page:** [7.1 From events to alerts](#71-from-events-to-alerts) · [7.2 New timer events](#72-new-timer-events) · [7.3 Discord](#73-discord) · [7.4 Email](#74-email) · [7.5 Browser push](#75-browser-push) · [7.6 Home Assistant (MQTT)](#76-home-assistant-mqtt) · [7.7 Weekly digest](#77-weekly-digest) · [7.8 Settings UI](#78-settings-ui) · [Done when](#done-when)

Phase 7 turns domain events into alerts on Discord, email, browser push and Home Assistant. It is the “wanted” feature: you get told when a wanted agent is announced, three days before their banner, when it goes live and before it ends.

## 7.1 From events to alerts

Add the `notifier` subscriber to the [Phase 3](05-phase-3-worker-and-scheduler.md) event loop. For each event it:

1. Works out which profiles care (for example `banner.scheduled` matters to every profile with a featured agent on its wishlist as `wanted`).
2. Builds one `Alert` per profile: `{ type, subject, title, body, url, imageUrl, at }`.
3. Looks up the profile's `alert_rules` for that type to get channels.
4. Skips it if `sent_alerts` already has the key `${profileId}:${type}:${subjectId}:${status}`, so restarts and re-syncs never repeat an alert.
5. Sends on each channel and records the key.

| Alert | Triggered by | Default channels |
| --- | --- | --- |
| Wanted agent announced | `character.announced` for a wanted id | Discord, email, push |
| Wanted agent banner scheduled | `banner.scheduled` featuring a wanted id | Discord, email |
| Banner starts in 3 days | `banner.soon` (new, see 7.2) | Discord, push |
| Banner live now | `banner.live` | Discord, push |
| Banner ends in 2 days (not yet pulled) | `banner.ending` | Discord, push |
| Event with currency ends in 2 days | `event.ending` with an amount | push |
| New code (and whether auto-redeem worked) | `code.new`, `code.redeemed` | Discord |
| Check-in failed or needs a captcha | `checkin.failed` | Discord, email |
| Account needs sign-in again | `account.reauth` | Discord, email |
| Source broken for 24 h | `source.down` (new, see 7.2) | email |

## 7.2 New timer events

Extend the [Phase 3](05-phase-3-worker-and-scheduler.md) `timers` job to also emit `banner.soon` 72 hours before a banner's start, and a `source.down` event when a source has been degraded for 24 hours (read from `source_health`).

## 7.3 Discord

POST the webhook URL with an embed. No library needed:

```ts
// Discord webhook sender. Webhooks accept up to 10 embeds; we send one per alert.
export async function sendDiscord(url: string, a: Alert) {
	const res = await fetch(url, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			username: 'Gacha Planner',
			embeds: [{ title: a.title, description: a.body, url: a.url, color: 0xf2c94c,
				thumbnail: a.imageUrl ? { url: a.imageUrl } : undefined, timestamp: a.at }]
		})
	});
	// 429 carries retry_after (seconds); wait once and retry.
	if (res.status === 429) { await Bun.sleep(((await res.json()).retry_after ?? 2) * 1000); return sendDiscord(url, a); }
	if (!res.ok) throw new Error(`Discord ${res.status}`);
}
```

Images in alerts point at `PUBLIC_BASE_URL/icons/...`; Discord must be able to reach that address. If your app is LAN-only, leave `imageUrl` empty.

## 7.4 Email

```bash
cd apps/worker && bun add nodemailer && bun add -d @types/nodemailer
```

Create one transport from `SMTP_URL` and send each alert as a short HTML email with a plain-text part. Gmail needs an app password (2-step verification on, then App passwords).

## 7.5 Browser push

1. `bun add web-push` in both apps. Generate keys once: `bunx web-push generate-vapid-keys`; add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT=mailto:you@example.com` to `.env`.
2. In the web app, add `src/service-worker.ts` (SvelteKit registers it) that handles `push` (show a notification) and `notificationclick` (open the alert URL).
3. A “Enable browser notifications” button in Settings calls `registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })` and saves the subscription in `push_subscriptions`.
4. The worker sends with `webpush.sendNotification(sub, JSON.stringify(alert))` and deletes subscriptions that answer 404 or 410.

Push needs HTTPS (or `localhost`). Test it now from a browser on the same machine at localhost; HTTPS for other devices comes with the reverse proxy in [Phase 12](17-phase-12-containers-ci-releases-and-unraid.md), which needs no change here.

## 7.6 Home Assistant (MQTT)

`bun add mqtt` in the worker, `MQTT_URL` in `.env`. On start, publish discovery configs so Home Assistant creates the sensors itself:

| Topic | Entity |
| --- | --- |
| `homeassistant/sensor/gacha_zzz_battery/config` | Battery charge (from the notes job) |
| `homeassistant/sensor/gacha_zzz_pity/config` | Current agent pity |
| `homeassistant/binary_sensor/gacha_zzz_checkin/config` | Checked in today |
| `homeassistant/sensor/gacha_next_wanted/config` | Next wanted banner (state = date, name in attributes) |

State goes to `gacha/<profile>/<sensor>/state` after each relevant job. Alerts also publish to `gacha/<profile>/alert` for automations.

## 7.7 Weekly digest

Add the `digest` job (Sunday 18:00) to `jobs.ts`. It emails one summary per profile: banners next week with your odds, events ending, currency gained this week, check-in streak, new codes, meta changes for agents you own, and the top 3 pull priorities.

## 7.8 Settings UI

Add an **Alerts** card to the Settings page: one row per alert type with a toggle per channel (writes `alert_rules`), a channel setup form (webhook URL, email address, MQTT on/off) stored sealed in profile settings, and a “send test alert” button that calls a worker endpoint.

## Done when

- [ ] Marking an announced agent as wanted, then replaying its `character.announced` event (`cli.ts replay <eventId>`), posts one Discord message and one email.
- [ ] Replaying it again sends nothing (dedupe works).
- [ ] A browser push arrives on the device that subscribed.
- [ ] Home Assistant shows the four sensors after a restart.
- [ ] The test digest arrives with this week's data.

---

[← Phase 6 — Web app (SvelteKit 3, themed per game)](08-phase-6-web-app.md) · [Contents](README.md) · [Phase 8 — App sign-in, profiles, security and admin data entry →](10-phase-8-app-sign-in-profiles-security.md)
