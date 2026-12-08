[← Phase 7 — Notifications and the weekly digest](09-phase-7-notifications-and-the-weekly-digest.md) · [Contents](README.md) · [Phase 9 — AI assist →](11-phase-9-ai-assist.md)

# Phase 8 — App sign-in, profiles, security and admin data entry

**On this page:** [8.1 Threat model in one table](#81-threat-model-in-one-table) · [8.2 App sign-in](#82-app-sign-in) · [8.3 Profiles and ownership](#83-profiles-and-ownership) · [8.4 Key rotation](#84-key-rotation) · [8.5 Outside requests](#85-outside-requests) · [8.6 Dependency hygiene](#86-dependency-hygiene) · [8.7 Admin role](#87-admin-role) · [8.8 Manual data entry (fallback and override)](#88-manual-data-entry-fallback-and-override) · [8.9 Image uploads](#89-image-uploads) · [8.10 Admin alerts when data pulling fails](#810-admin-alerts-when-data-pulling-fails) · [8.11 Tests](#811-tests) · [Done when](#done-when)

Phase 8 puts a lock on the app before it leaves your desk: a sign-in for the web UI, per-profile separation, and a pass over how secrets, cookies and outside requests are handled. Everything until now assumed a trusted local machine.

## 8.1 Threat model in one table

| Risk | Mitigation |
| --- | --- |
| Someone on the LAN opens the app and reads or uses your HoYoLAB session | App sign-in ([8.2](#82-app-sign-in)), sessions bound to a cookie |
| Database or backup file is copied | Cookies and webhook URLs are sealed with `APP_SECRET` ([Phase 4](06-phase-4-hoyolab-sidecar.md)); the key lives only in `.env` |
| A cross-site page triggers a form action | SvelteKit's built-in origin check on form posts; keep `csrf.checkOrigin` on |
| A synced page injects script into the UI | Svelte escapes text by default; never use `{@html}` on synced text, sanitise kit HTML on ingest ([2.6](04-phase-2-sync-pipeline-and-the-zzz.md#26-source-hoyowiki-faction-additional-ability-kit-text)) |
| Sidecar or worker reached from outside | Neither publishes a port; both require their bearer tokens |
| HoYoLAB flags the account for odd traffic | One request per account per job, jittered check-in, never parallel calls per account |
| Logs leak secrets | `redact()` from [Phase 3](05-phase-3-worker-and-scheduler.md) on every log line |

## 8.2 App sign-in

Single-household app, so keep it simple and strong:

1. Add `users` (id, name, password hash, created) and `sessions` (id hash, user id, expires) to the schema; generate and migrate. Each profile gets an owner user id.
2. Hash passwords with `Bun.password.hash(pw)` (argon2id by default) and check with `Bun.password.verify`.
3. Session tokens: 32 random bytes (`crypto.getRandomValues`), sent as an `HttpOnly`, SameSite=Lax cookie (Secure set when the request came over HTTPS, so plain-HTTP LAN use works until [Phase 12](17-phase-12-containers-ci-releases-and-unraid.md) adds TLS); store only the SHA-256 of the token. Expire after 30 days, renew on use.
4. In `hooks.server.ts`, load the session before anything else and redirect to `/login` when missing. Exempt `/login`, `/api/ical/[token]` (its own token) and static assets.
5. First run: if `users` is empty, `/login` shows “create the first account” instead.
6. Rate-limit `/login`: 5 failures per IP per 15 minutes (an in-memory map is enough for one instance).

**Across subdomains.** When `PUBLIC_ROOT_DOMAIN` is set ([6.12](08-phase-6-web-app.md#612-per-game-subdomains)), give the session cookie `Domain=gacha-db.moe` (the root without its port), so one sign-in covers every game's subdomain. `/login` lives on the root (6.12 redirects it there); after signing in, return to the page in `?next=`, accepted only when its host is the root or one of the subdomains in `SUBDOMAINS`, so the login page cannot be used to send people to other sites.

Passkeys can come later with `@simplewebauthn/server`; the session layer above does not change.

## 8.3 Profiles and ownership

Every query in `src/lib/server/` takes a `profileId`, and `hooks.server.ts` checks that the signed-in user owns the profile in the profile cookie. Accounts, alerts channels and push subscriptions never cross profiles. Household members each get a user and their own profiles.

## 8.4 Key rotation

Add `cli.ts rotate-secret`: it reads `APP_SECRET` and `APP_SECRET_NEW`, re-seals every `accounts.secret` and sealed setting in one transaction, then tells you to swap the variables and restart.

## 8.5 Outside requests

Re-read the polite-fetch settings for every source: per-host gaps, a user agent with a contact URL, ETag use, and cadences no tighter than 3.1. Check each site's terms and `robots.txt`, note the result in `docs/sources.md`, and disable any source whose terms forbid automated access.

## 8.6 Dependency hygiene

- Lockfiles committed (`bun.lock`, `uv.lock`); CI installs with `--frozen-lockfile` / `--frozen`.
- Enable Dependabot for `bun`, `uv` (pip ecosystem), GitHub Actions and Docker, weekly.
- `genshin` stays pinned; upgrades go through the [Phase 4](06-phase-4-hoyolab-sidecar.md) tests.

## 8.7 Admin role

1. Add a `role` column to `users` (`'admin' | 'member'`, default `member`); generate and migrate. The first-run user ([8.2](#82-app-sign-in)) becomes `admin`. Admins can promote others in Settings → Users.
2. In `hooks.server.ts`, any path under `/admin` requires `role === 'admin'` (403 otherwise). Every admin form action checks the role again on its own, so a missed hook rule cannot open a write.
3. Add an `audit_log` table (id, user id, action, game, kind, entity id, before json, after json, at). Every admin write appends one row; the admin pages show it per record.

## 8.8 Manual data entry (fallback and override)

Admins can enter characters, W-Engines, Bangboo, banners, events and materials by hand when a source cannot provide them, and correct a synced value that is wrong. Manual values go through the same [Phase 2](04-phase-2-sync-pipeline-and-the-zzz.md) pipeline, so merging, provenance, the engine refresh and alerts all work for them unchanged.

**Storage.** Add `manual_entries` (id, game, kind, entity id, fields json, mode, note, created by, created at, retired at) to the schema; generate and migrate. `mode` decides precedence per field:

| Mode | Wins over synced data? | Use it when |
| --- | --- | --- |
| `fallback` | No: used only while no source has a value | A source is down or never had this (a banner the news parser missed, an event amount OCR could not read) |
| `override` | Yes: always wins until removed | A source has a value but it is wrong |

A manual entry may create a whole new record (a new banner with every required field) or set just some fields of an existing one (only `currencyAmount` on an event).

**A manual source in every adapter.** Add `packages/adapters/_shared/manual.ts` (depends on `@gp/core`, `@gp/db`) and list it in every `sources` list of the ZZZ adapter:

```ts
// Turns active manual entries into ordinary source records, so the pipeline treats them like any
// other source. Overrides and fallbacks are separate source ids so precedence can rank them apart.
export function manualSource<T>(game: GameId, kind: string, mode: 'override' | 'fallback'): Source<T> {
	return {
		id: `manual-${mode}`,
		cadence: '@manual', // not scheduled: runs when an admin saves, and inside every sync of its kind
		async run() {
			const rows = await activeManualEntries(game, kind, mode); // retiredAt IS NULL
			const records = rows.map((r) => ({
				id: r.entityId, game, ...r.fields,
				provenance: { source: `manual-${mode}`, fetchedAt: r.createdAt, confidence: 'user' as const }
			})) as T[];
			return { records, raw: [] }; // manual data is already stored; no snapshot needed
		}
	};
}
```

Then put `manual-override` first and `manual-fallback` last in every field of the adapter's `precedence` map, and make field-less precedence (the “newest value” rule from 2.12) rank them the same way. Add a test: a fallback loses to a synced value, an override beats it, and removing the override brings the synced value back.

**Validation.** Define one zod schema per kind in `@gp/core` (`CharacterInput`, `WeaponInput`, `BannerInput`, `EventInput`, …) from the [Phase 1](03-phase-1-database-and-core-types.md) types, with game-specific enums (roles, attributes) taken from the adapter. The admin forms and the import (below) both validate with them, so a manual banner can never lack an end date or name an unknown character id.

**Admin pages.**

```text
src/routes/admin/
├─ +page.svelte                 inbox: open data gaps (8.10), failing sources, recent manual edits
├─ data/[game]/[kind]/          list of records with a source column per field and a MANUAL filter
│  ├─ new/                      create a record (all required fields)
│  └─ [id]/                     edit: each field shows the synced value, its source and age, and
│                               “Set fallback” / “Override” / “Clear manual” buttons
└─ assets/                      uploaded images (8.9)
```

Saving an entry writes `manual_entries` and `audit_log`, then calls the worker's `POST /run/merge-manual?game=&kind=`. That job runs the merge step ([2.12](04-phase-2-sync-pipeline-and-the-zzz.md#212-merge-and-emit--appsworkersrcsyncts)) for that kind with the manual sources included, so the record updates, `domain_events` fire (a manually entered banner featuring a wanted agent still sends the wanted alert) and the engine refreshes.

Forms per kind:

| Kind | Fields |
| --- | --- |
| Character | id (or “generate” for unreleased), name, rarity, role, attribute, variant, faction, released, Additional Ability text, icon (upload) |
| W-Engine | id, name, rarity, role, signature for, passive text, icon |
| Bangboo | id, name, rarity, skill text, icon |
| Banner | channel name, kind, featured S-rank (character or W-Engine picker), featured A-ranks, start (or “after version update”), end, rerun, version, banner art |
| Event | name, start, end, requirements, reward types, Polychrome amount, banner art (with “read amount with OCR”) |
| Material | id, name, source activity, Battery cost, drops per run, icon |

Dates are entered in server time with the server selector, then stored as UTC, the same conversion the news parser uses ([2.7](04-phase-2-sync-pipeline-and-the-zzz.md#27-source-hoyolab-news-banners-events-announcements)).

**Bulk entry.** Each list page also accepts a CSV or JSON paste validated by the same schema, with a dry-run preview of every change before it is saved. This is the fast way to enter a whole version's banners if the news source is down on patch day.

**Retiring fallbacks.** A fallback stays stored but stops mattering once a synced value appears. When the merge step sees a synced value for a field that has an active fallback, it sets the fallback's `retiredAt`, writes an audit row and emits `manual.superseded` ([8.10](#810-admin-alerts-when-data-pulling-fails)). If the two values differ, the alert says so, which tells you whether your entry or the source was wrong. Overrides never retire by themselves.

**Display.** The UI shows confidence `user` as a MANUAL badge (add it to `ProvenanceBadge`), with the admin's note on hover.

## 8.9 Image uploads

Admins can upload character, W-Engine, Bangboo and material icons, and banner or event art.

1. `bun add sharp` in `apps/web` (the worker already has it from 2.10).
2. The form action reads the file from `request.formData()`. Reject files over 5 MB and anything whose first bytes are not PNG, JPEG or WebP (check the bytes, not the file name or the browser's content type). SVG is not accepted, because it can carry script.
3. Re-encode with sharp to WebP (`sharp(buf).rotate().resize({ width: 1024, withoutEnlargement: true }).webp({ quality: 90 })`). This strips metadata and anything that is not image data.
4. Save as `DATA_DIR/uploads/<sha256>.webp` and record it in an `assets` table (hash, original name, width, height, uploaded by, uploaded at; add it now and migrate). Identical uploads reuse the same file.
5. Serve uploads from `src/routes/assets/[hash]/+server.ts` with `content-type: image/webp`, `x-content-type-options: nosniff` and a one-year immutable cache header. The hash parameter must match `^[a-f0-9]{64}$`.
6. The manual entry stores `/assets/<hash>` in `iconUrl` or the art field. Synced icons keep coming from `DATA_DIR/icons`, so a later Enka icon ([2.5](04-phase-2-sync-pipeline-and-the-zzz.md#25-source-enka-store-agents-w-engines-icons)) replaces a fallback icon through the normal merge.

For event art, “read amount with OCR” sends the uploaded image to a new worker endpoint that runs the 2.10 OCR and pre-fills the Polychrome field for the admin to confirm.

## 8.10 Admin alerts when data pulling fails

Admins hear about two kinds of trouble: a source that fails, and data that is missing even though every source says it is fine.

**Gap checks.** Add a `data_gaps` table (key, game, kind, entity id, reason, detected at, resolved at) and a `gaps` job (hourly) to `jobs.ts`. Each check either opens a gap (once per key) or resolves it:

| Check | Gap opens when |
| --- | --- |
| Banner without start | A banner still has `startAt = null` an hour after its version's update time |
| Version without banners | A version update was parsed 24 h ago and no banner exists for that version |
| Unknown featured character | A banner names a character id that is not in `characters` |
| Character without kit | A released character has no Additional Ability text 48 h after first seen |
| Event without amount | An event lists Polychromes as a reward but has no amount after OCR ran |
| Missing icon | A character, W-Engine or Bangboo has no icon after a day |
| Stale source | A source's last success is older than three times its cadence |

**New events and alerts.** Extend the [Phase 2](04-phase-2-sync-pipeline-and-the-zzz.md) merge helpers so `markUnhealthy` emits `source.failed` on the third consecutive failure, and `markHealthy` emits `source.recovered` when a degraded source succeeds. The `gaps` job emits `data.gap` and `data.gap.resolved`. Add these to the [Phase 7](09-phase-7-notifications-and-the-weekly-digest.md) notifier, sent only to admin users, with their own channel settings (an admin Discord webhook can differ from the alerts webhook):

| Alert | Event | Says |
| --- | --- | --- |
| Source failing | `source.failed` | Which source, the error code, last success, which records may go stale |
| Source down 24 h | `source.down` ([7.2](09-phase-7-notifications-and-the-weekly-digest.md#72-new-timer-events)) | Same, now sent to admins as well as the email channel |
| Data needs a fallback | `data.gap` | What is missing, with a button that opens the matching admin form pre-filled with what is known |
| Source recovered | `source.recovered` | Which fallbacks it may now replace |
| Manual value superseded | `manual.superseded` | Your value, the synced value, and whether they matched |

The admin inbox (`/admin`) lists open gaps and failing sources with the same buttons, so nothing depends on reading the alert.

## 8.11 Tests

- Precedence: fallback loses, override wins, clearing restores synced data, superseded fallbacks retire with an event.
- Schemas: each kind rejects a record missing a required field or naming an unknown id.
- Uploads: an SVG, a renamed text file and a 6 MB image are rejected; a PNG is stored as WebP and served with the right headers.
- Roles: a member gets 403 on every `/admin` route and admin form action.
- Gaps: each check opens and resolves with fixture data, and opens only once per key.

## Done when

- [ ] Opening the app in a private window redirects to `/login`; the first-run flow creates your user as admin.
- [ ] A second user cannot open your profile by editing the profile cookie, and gets 403 on `/admin`.
- [ ] `rotate-secret` re-seals all secrets and the roster job still works afterwards.
- [ ] A grep of a day of logs finds no `ltoken`, `cookie_token` or webhook URL.
- [ ] Blocking the news source (point it at a bad URL) sends a source-failing alert after three runs, and the Calendar keeps its last good data.
- [ ] Entering a fallback banner with uploaded art shows it on the Calendar with a MANUAL badge and fires the wanted alert when it features a wanted agent.
- [ ] Restoring the source retires the fallback and sends a superseded alert.

---

[← Phase 7 — Notifications and the weekly digest](09-phase-7-notifications-and-the-weekly-digest.md) · [Contents](README.md) · [Phase 9 — AI assist →](11-phase-9-ai-assist.md)
