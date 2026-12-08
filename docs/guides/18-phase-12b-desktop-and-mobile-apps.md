[← Phase 12 — Containers, CI releases and Unraid](17-phase-12-containers-ci-releases-and-unraid.md) · [Contents](README.md) · [Phase 12C — Offline edits (queued) →](19-phase-12c-offline-edits.md)

# Phase 12B — Desktop and mobile apps (Tauri)

**On this page:** [12B.1 What the app shows, and when](#12b1-what-the-app-shows-and-when) · [12B.2 Prerequisites](#12b2-prerequisites) · [12B.3 Server side: handshake, snapshot, devices, alerts](#12b3-server-side-handshake-snapshot-devices-alerts) · [12B.4 Scaffold `apps/native`](#12b4-scaffold-appsnative) · [12B.5 Which addresses get native access](#12b5-which-addresses-get-native-access) · [12B.6 Native features in the web app](#12b6-native-features-in-the-web-app) · [12B.7 Offline mode (read-only)](#12b7-offline-mode-read-only) · [12B.8 First run on desktop](#12b8-first-run-on-desktop) · [12B.9 Mobile](#12b9-mobile) · [12B.10 Versions, releases and app updates](#12b10-versions-releases-and-app-updates) · [12B.11 Tests](#12b11-tests) · [Done when](#done-when)

Phase 12B wraps the running server in apps for Windows, macOS, Linux, Android and iOS (features 98–100). Online, an app opens your server in its own window and adds native extras: a tray menu, system notifications, a global search shortcut, start with your computer, `gacha://` links, QR pairing and biometric unlock. Each time it is online it also keeps a local copy of your data; when the server cannot be reached it opens a bundled, read-only version of the main screens instead, and offers to update once the server is back. Tauri serves only static files and cannot run SvelteKit's server, which is why the live app is your server and the offline app is a static build of the shared screens ([6.13](08-phase-6-web-app.md#613-shared-ui-package-and-data-layer)). It builds on the HTTPS address (12), subdomains ([6.12](08-phase-6-web-app.md#612-per-game-subdomains)), the shared UI package ([6.13](08-phase-6-web-app.md#613-shared-ui-package-and-data-layer)), alerts (7), sessions ([8.2](10-phase-8-app-sign-in-profiles-security.md#82-app-sign-in)) and search (9C). Rust stays at what the Tauri CLI generates.

## 12B.1 What the app shows, and when

1. A small bundled start page reads the saved server address and calls its handshake ([12B.3](#12b3-server-side-handshake-snapshot-devices-alerts)) with a 4-second timeout.
2. **Reachable:** the window navigates to the server. That is the normal web app; a capability ([12B.5](#12b5-which-addresses-get-native-access)) lets it use the native plugins and refresh the local copy in the background.
3. **Unreachable, with a local copy:** the window opens the offline app ([12B.7](#12b7-offline-mode-read-only)): Dashboard, Agents, agent pages, Team Builder, Pulls, Database and Search, read-only, under a banner saying how old the copy is.
4. **Unreachable, no copy yet:** a short screen says so, with Retry.
5. While offline the app retries the handshake every minute. When the server answers and its data is newer than the copy, the banner offers **Update** (download the new copy and stay) or **Go live**.

## 12B.2 Prerequisites

| Tool | Needed for |
| --- | --- |
| Rust (install with `rustup`, stable channel) | Every build. You never edit Rust beyond what 12B.4 says |
| Microsoft C++ Build Tools and WebView2 (already on Windows 10/11) | Windows builds |
| Xcode command-line tools | macOS builds |
| WebKitGTK 4.1 and the build packages on Tauri's prerequisites page | Linux builds |
| Android Studio (SDK, NDK) and a phone or emulator | Android |
| A Mac with Xcode; a paid Apple Developer membership to keep the app installed beyond short-lived test builds | iOS |

## 12B.3 Server side: handshake, snapshot, devices, alerts

Add these to `apps/web`:

| Endpoint | Auth | Returns |
| --- | --- | --- |
| `GET /api/app/handshake` | none | `{ app: 'gacha-planner', serverVersion, serverTime, snapshotSchema, minAppVersion, latestAppVersion }` |
| `POST /api/app/devices` | session ([8.2](10-phase-8-app-sign-in-profiles-security.md#82-app-sign-in)) | Registers this device (name, platform) and returns `{ deviceId, token }`: 32 random bytes, stored as a SHA-256 hash like sessions |
| `GET /api/app/snapshot?game=zzz` | device token (`Authorization: Bearer`) | The local copy described below, with an `ETag`; `If-None-Match` answers 304 |
| `GET /api/app/icons/:kind/:id.webp` | device token | A 160 px WebP from the icon cache ([2.5](04-phase-2-sync-pipeline-and-the-zzz.md#25-source-enka-store-agents-w-engines-icons)) |
| `GET /api/app/summary` | session | Per game: stamina, pulls on hand, today's check-in (for the tray) |
| `GET /api/app/alerts?since=` | session or device token | Unread app alerts (below) |
| `GET /pair?code=` | pairing code | Mobile pairing ([12B.9](#12b9-mobile)) |

Settings gains a **Devices** card listing devices (name, platform, last seen) with Remove, which deletes the token.

**The snapshot** is one JSON document per profile and game. A new `snapshot` subscriber on the event loop ([3.5](05-phase-3-worker-and-scheduler.md#35-event-loop)) rebuilds it whenever `engine.refresh` runs and stores it gzip-compressed in `engine_cache` under `snapshot:<game>`. Put the type and its version number in `@gp/core` so server and app share them:

```ts
// The local copy the apps keep. Bump SNAPSHOT_SCHEMA when a field changes meaning or is removed;
// adding an optional field needs no bump.
export const SNAPSHOT_SCHEMA = 1;

export interface Snapshot {
	schema: number; // SNAPSHOT_SCHEMA when it was built
	game: GameId;
	profileId: number;
	builtAt: string; // shown as “data from …”
	etag: string; // SHA-256 of the rest of the document
	characters: Character[];
	weapons: Weapon[];
	banners: Banner[];
	events: GameEvent[];
	tiers: TierRow[];
	usage: UsageRow[];
	rules: PairRule[]; // approved rules only
	roster: RosterRow[];
	wishlist: WishRow[];
	goals: GoalRow[];
	savedTeams: SavedTeamRow[];
	account: AccountState | null; // currency, pity, last HoYoLAB sync
	icons: { kind: 'character' | 'weapon' | 'item'; id: string; hash: string }[]; // downloaded separately
}
```

Nothing secret goes in: no cookies, tokens, admin data or other profiles. A ZZZ copy is a few hundred KB of JSON before compression; icons are the bulk and download only when their hash changes.

**Alerts for the apps.** Add an `app` channel to the [Phase 7](09-phase-7-notifications-and-the-weekly-digest.md) notifier that writes `app_alerts` rows (profile, id, title, body, url, created, read) for `/api/app/alerts`. Discord, email and web push stay the way to reach you when no app is running.

**Frames.** Tauri's documentation warns that on Linux and Android a page's native access cannot be told apart from an iframe inside it. So inside the app the web app shows videos (9C) as links instead of embedded players (`isTauri()`, 12B.6), and the server's CSP sets `frame-ancestors 'none'`.

## 12B.4 Scaffold `apps/native`

`apps/native` is a SvelteKit app built as static files with `adapter-static` in single-page mode. It holds the start page ([12B.1](#12b1-what-the-app-shows-and-when)), the first-run screens ([12B.8](#12b8-first-run-on-desktop), [12B.9](#12b9-mobile)), the offline app ([12B.7](#12b7-offline-mode-read-only)) and the Tauri project in `src-tauri/`. Create it with `bunx sv create native` (minimal template, TypeScript) inside `apps/`, then:

```bash
cd apps/native
bun add -D @sveltejs/adapter-static @tauri-apps/cli@^2
bun add @gp/core@workspace:* @gp/engine@workspace:* @gp/ui@workspace:* @tauri-apps/api@^2
bunx tauri init   # name: Gacha Planner · frontend dist: ../build · dev URL: http://localhost:5174
                  # dev command: bun run dev · build command: bun run build
```

```ts
// apps/native/vite.config.ts — Tauri serves static files only, so build a single-page app with one fallback page.
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [tailwindcss(), sveltekit({ adapter: adapter({ fallback: 'index.html' }) })],
	server: { port: 5174, strictPort: true }
});
```

Add `export const ssr = false;` to `src/routes/+layout.ts`. Then add the plugins:

```bash
bunx tauri add store && bunx tauri add http && bunx tauri add sql && bunx tauri add notification
bunx tauri add deep-link && bunx tauri add os && bunx tauri add process
bunx tauri add global-shortcut && bunx tauri add autostart && bunx tauri add updater   # desktop
bunx tauri add barcode-scanner && bunx tauri add biometric && bunx tauri add haptics  # mobile
```

`tauri add` installs each plugin's crate and npm package, registers it in `src-tauri/src/lib.rs` and adds its default permission to the bundled pages' capability. Three hand edits: in `src-tauri/Cargo.toml` give `tauri-plugin-sql` the `sqlite` feature and `tauri` the `tray-icon` feature; in `lib.rs`, wrap the desktop-only plugins (global-shortcut, autostart, updater) in `#[cfg(desktop)]` if the CLI did not.

In `src-tauri/tauri.conf.json`: `identifier` `moe.gachadb.planner`; the `main` window 1440×900 with `decorations: false` (the title bar is drawn by the page, 12B.6); `plugins.deep-link` with the scheme `gacha`; `plugins.updater` as in 12B.10.

## 12B.5 Which addresses get native access

Only your server's pages may call native plugins, and the list of servers is fixed at build time, so typing some other site into the app can never give it native access. `apps/native/scripts/gen-capability.ts` writes the capability before every dev run and build (`"tauri:prep": "bun scripts/gen-capability.ts"`, run by `tauri:dev` and `tauri:build`):

```ts
// Writes the capabilities that let ONLY your server(s) use native plugins, plus the server list the
// first-run screens offer. Usage: GP_SERVERS=https://gacha-db.moe bun scripts/gen-capability.ts
import { mkdirSync, writeFileSync } from 'node:fs';

const servers = (process.env.GP_SERVERS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
if (!servers.length) throw new Error('Set GP_SERVERS, e.g. GP_SERVERS=https://gacha-db.moe');
const hosts = servers.map((s) => {
	const u = new URL(s);
	if (u.protocol !== 'https:' || u.pathname !== '/' || u.search) throw new Error(`${s}: use https:// with no path`);
	return u.host;
});
// Each server and its per-game subdomains (6.12).
const urls = hosts.flatMap((h) => [`https://${h}`, `https://*.${h}`]);
const http = { identifier: 'http:default', allow: urls.map((u) => ({ url: `${u}/*` })) };

// Permissions shared by desktop and mobile; confirm exact names with `bunx tauri permission ls`.
const common = ['core:default', 'notification:default', 'deep-link:default', 'store:default', 'os:default', 'sql:default', http];
const capability = (identifier: string, platforms: string[], extra: unknown[]) => ({
	identifier, windows: ['main'], platforms, remote: { urls }, permissions: [...common, ...extra]
});

mkdirSync('src-tauri/capabilities', { recursive: true });
writeFileSync('src-tauri/capabilities/server-desktop.json', JSON.stringify(capability('server-desktop', ['windows', 'macOS', 'linux'], [
	'core:window:allow-minimize', 'core:window:allow-toggle-maximize', 'core:window:allow-close', 'core:window:allow-start-dragging',
	'core:tray:default', 'core:menu:default', 'global-shortcut:default', 'autostart:default', 'updater:default', 'process:default'
]), null, 2));
writeFileSync('src-tauri/capabilities/server-mobile.json', JSON.stringify(capability('server-mobile', ['android', 'iOS'], [
	'barcode-scanner:default', 'biometric:default', 'haptics:default'
]), null, 2));
// The bundled pages (start, first run, offline) also fetch from the server through the http plugin.
writeFileSync('src-tauri/capabilities/local-http.json', JSON.stringify({ identifier: 'local-http', windows: ['main'], permissions: [http] }, null, 2));
writeFileSync('src/lib/servers.json', JSON.stringify(servers));
```

## 12B.6 Native features in the web app

The live app is the normal web app, so the native extras live in `apps/web/src/lib/native/` and load only inside the app. Add `@tauri-apps/api` and the plugins' npm packages to `apps/web`; in a normal browser none of this code runs.

```ts
// apps/web/src/lib/native/index.ts — called from the root +layout.svelte; does nothing in a browser.
import { isTauri } from '@tauri-apps/api/core';

export async function startNative() {
	if (!isTauri()) return;
	const { platform } = await import('@tauri-apps/plugin-os');
	const desktop = !['android', 'ios'].includes(platform());
	const parts = [import('./alerts'), import('./links'), import('./copy')];
	if (desktop) parts.push(import('./tray'), import('./shortcut'), import('./updates'));
	for (const part of await Promise.all(parts)) await part.start();
}
```

| Part | What it does | Plugin |
| --- | --- | --- |
| `TitleBar.svelte` | Desktop only: the title bar from the mockup with game tabs and search; the bar has `data-tauri-drag-region`; its buttons call `getCurrentWindow().minimize()`, `.toggleMaximize()` and `.close()` | core window |
| `tray.ts` | Tray menu: Open, Sync now, Quick search, Quit, and a line per game from `/api/app/summary`, refreshed every 5 minutes. Created once per app run (a `sessionStorage` flag, since a reload re-runs the layout) | core tray and menu |
| `shortcut.ts` | Registers `CommandOrControl+Shift+G`: shows and focuses the window and opens the search palette (9C) | global-shortcut |
| `alerts.ts` | Polls `/api/app/alerts` every 60 seconds, shows each as a system notification and marks it read | notification |
| `links.ts` | Opens `gacha://zzz/team` at `gameUrl('zzz', '/team')` ([6.12](08-phase-6-web-app.md#612-per-game-subdomains)) | deep-link |
| `copy.ts` | If the device has no token yet, calls `POST /api/app/devices` and saves the token in the store; then refreshes the local copy ([12B.7](#12b7-offline-mode-read-only)) when the server's ETag changed | store, http, sql |
| `updates.ts` | Checks for a new app version at start and shows “Update ready — Restart now”; then `downloadAndInstall()` and `relaunch()` | updater, process |
| Settings → This device | Start with your computer, notifications, shortcut, remove this device | autostart |

While `isTauri()` is true, the web app also shows 9C videos as links (12B.3, Frames).

## 12B.7 Offline mode (read-only)

**Storage.** The copy lives in `offline.db` in the app's data folder, opened with the sql plugin. Two tables are enough: `snapshot (game PRIMARY KEY, etag, schema, built_at, body)`, where `body` is the snapshot JSON as received, and `icons (kind, id, hash, data, PRIMARY KEY (kind, id))`, where `data` is the WebP as base64 so it can be shown as a `data:` URL with no file access.

**Refreshing the copy.** One function serves both `copy.ts` online and the **Update** button offline; put it in `@gp/ui` so both apps import it:

```ts
// Downloads the copy for one game if the server has a newer one, then any icons whose hash changed.
import { fetch } from '@tauri-apps/plugin-http';
import Database from '@tauri-apps/plugin-sql';
import { SNAPSHOT_SCHEMA, type GameId, type Snapshot } from '@gp/core';

export async function refreshCopy(server: string, token: string, game: GameId) {
	const db = await Database.load('sqlite:offline.db');
	const auth = { authorization: `Bearer ${token}` };
	const [have] = await db.select<{ etag: string }[]>('SELECT etag FROM snapshot WHERE game = $1', [game]);
	const res = await fetch(`${server}/api/app/snapshot?game=${game}`, { headers: have ? { ...auth, 'if-none-match': have.etag } : auth });
	if (res.status === 304) return 'current';
	if (!res.ok) throw new Error(`snapshot: HTTP ${res.status}`);
	const snap = (await res.json()) as Snapshot;
	if (snap.schema !== SNAPSHOT_SCHEMA) return 'app-too-old'; // keep the old copy; ask for an app update
	await db.execute('INSERT OR REPLACE INTO snapshot VALUES ($1, $2, $3, $4, $5)', [game, snap.etag, snap.schema, snap.builtAt, JSON.stringify(snap)]);
	const rows = await db.select<{ kind: string; id: string; hash: string }[]>('SELECT kind, id, hash FROM icons');
	const known = new Map(rows.map((r) => [`${r.kind}/${r.id}`, r.hash]));
	for (const icon of snap.icons) {
		if (known.get(`${icon.kind}/${icon.id}`) === icon.hash) continue; // unchanged since the last download
		const img = await fetch(`${server}/api/app/icons/${icon.kind}/${icon.id}.webp`, { headers: auth });
		if (!img.ok) continue; // a missing icon shows the initials tile instead
		const b64 = btoa(String.fromCharCode(...new Uint8Array(await img.arrayBuffer())));
		await db.execute('INSERT OR REPLACE INTO icons VALUES ($1, $2, $3, $4)', [icon.kind, icon.id, icon.hash, b64]);
	}
	return 'updated';
}
```

**Starting up.** `apps/native/src/lib/start.ts` implements 12B.1: read the server from the store; call the handshake with a 4-second timeout through the http plugin; if it answers, `window.location.replace(server)`; if not, open `/offline/<game>` for the newest copy, or `/no-copy` when there is none.

**The offline screens.** `apps/native/src/lib/offline-reader.ts` implements `GameReader` ([6.13](08-phase-6-web-app.md#613-shared-ui-package-and-data-layer)) over the stored snapshot: it parses `body` once, answers each method from it, runs the engine for `teams()`, and turns icon references into `data:image/webp;base64,…` URLs. The routes under `src/routes/offline/[game]/` render the `@gp/ui` page components with it: Dashboard, Agents, agent pages, Team Builder (scores, swaps and odds work; saving does not), Pulls (odds and simulator work), Database and Search (a simple in-memory index over names and kit text). Controls that need the server (Sync now, save, wishlist, Ask, check-in) are disabled with “Needs your server”.

**The banner** sits above every offline screen:

| State | Banner |
| --- | --- |
| Offline | Offline · data from Dec 8, 14:02 |
| Server back, newer data | Your server is back. Newer data from 16:00 is available. **Update** · **Go live** |
| Server back, same data | Your server is back. **Go live** |
| Copy too old for the server | Your server's data needs a newer app version. **Get the update** |

The check runs every 60 seconds while offline: handshake, then a snapshot request with `If-None-Match`, which costs a 304 when nothing changed.

## 12B.8 First run on desktop

The `/connect` screen (mockup: Desktop-Connect) offers only the servers from `servers.json` ([12B.5](#12b5-which-addresses-get-native-access)). It shows the handshake checks (reachable; `serverVersion` and `minAppVersion` compatible) and three switches (start with your computer, quick-search shortcut, notifications), then **Continue** saves the server in the store and opens the server's sign-in page ([8.2](10-phase-8-app-sign-in-profiles-security.md#82-app-sign-in)). After sign-in the live app registers the device ([12B.6](#12b6-native-features-in-the-web-app)) and downloads the first copy.

## 12B.9 Mobile

```bash
bunx tauri android init      # Android Studio must be installed first
bunx tauri ios init          # on a Mac with Xcode
bunx tauri android dev       # or: bunx tauri ios dev
```

- **Layout.** Give the phone layout from 6.10 a bottom tab bar (Home, Teams, Pulls, Database, More) below 640 px, in `@gp/ui`, so the mobile site, the live app and the offline app all get it.
- **Pairing** (mockup: Mobile-Connect). Settings → Devices → Pair a phone shows a QR code of `https://gacha-db.moe/pair?code=<code>`: 32 random bytes, single use, valid 5 minutes, stored hashed in a `pairing_codes` table. The app scans it (barcode-scanner), checks that the host is in `servers.json`, saves the server and opens that URL; the server checks the code, creates a session ([8.2](10-phase-8-app-sign-in-profiles-security.md#82-app-sign-in)) and redirects home, where 12B.6 registers the device. Typing the address and signing in also works.
- **Biometric lock.** When the app returns from the background after more than 5 minutes, cover the page and call the biometric plugin's `authenticate()`; it can fall back to the device passcode. A switch on the pairing screen turns it on.
- **Notifications** appear while the app is open ([12B.6](#12b6-native-features-in-the-web-app)); closed, you still get Discord, email or web push ([Phase 7](09-phase-7-notifications-and-the-weekly-digest.md)).
- The tray, shortcut, start-with-computer and updater parts are skipped on phones by the platform check in 12B.6.

## 12B.10 Versions, releases and app updates

- **One version number.** The apps share the repository's version tags ([12.5](17-phase-12-containers-ci-releases-and-unraid.md#125-release-workflow--githubworkflowsreleaseyml)). The handshake's `minAppVersion` lets the live site warn an outdated app, and `SNAPSHOT_SCHEMA` ([12B.3](#12b3-server-side-handshake-snapshot-devices-alerts)) decides whether an app can read the server's copy at all.
- **Desktop updates.** Once: `bunx tauri signer generate -w ~/.tauri/gacha-planner.key`. Put the public key in `plugins.updater.pubkey` and the endpoint `https://github.com/<you>/gacha-planner/releases/latest/download/latest.json` in `plugins.updater.endpoints`. Store the private key and its password as the CI secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`; never commit them.
- **Release builds.** Add a matrix job (windows-latest, macos-latest, ubuntu-22.04) to the release workflow from 12.5 that runs `tauri-apps/tauri-action` with `GP_SERVERS` set. It builds the installers, signs the update bundles and uploads them with `latest.json` to the same GitHub release as the server images.
- **Code signing.** Unsigned Windows and macOS builds install but show SmartScreen and Gatekeeper warnings, which is acceptable on your own machines. A notarised macOS build needs an Apple developer account.
- **Android.** `bunx tauri android build --apk`, sign it with your own keystore and install the APK on the phone.
- **iOS.** Build and run from Xcode on your phone; installing beyond short-lived test builds needs a paid Apple Developer membership (TestFlight).
- **Phones don't update themselves:** the live site and the offline banner show “A new app version is available” when the handshake's `latestAppVersion` is newer.

## 12B.11 Tests

- `gen-capability.ts`: accepts only `https://` addresses without a path, and the capability lists exactly those hosts and their subdomains.
- Snapshot: built per profile and game; contains no cookies, tokens, admin data or other profiles (serialize a fixture and search it); the ETag changes only when content changes; `If-None-Match` gets 304.
- Pairing codes: single use, expire after 5 minutes, and the app refuses a QR code whose host is not in `servers.json`.
- Offline reader: from a fixture snapshot every `@gp/ui` page view builds without a server, and team scores equal the server's for the same data.
- Start-up: reachable → live; unreachable with a copy → offline; unreachable without one → the no-copy screen; a copy with another `schema` is kept and reported as needing an app update.
- By hand: on a phone in airplane mode the app opens offline with the banner; back online, Update appears within a minute.

## Done when

- [ ] The desktop app opens your server live with the custom title bar, tray menu, quick-search shortcut and system notifications.
- [ ] With the server stopped, the app opens the offline copy showing “data from …”; when the server is back the Update prompt appears within a minute, and Update refreshes the copy.
- [ ] A phone pairs by QR code, unlocks with biometrics and opens the offline copy in airplane mode.
- [ ] A version tag produces installers and `latest.json`, and an older desktop app offers the update.

---

[← Phase 12 — Containers, CI releases and Unraid](17-phase-12-containers-ci-releases-and-unraid.md) · [Contents](README.md) · [Phase 12C — Offline edits (queued) →](19-phase-12c-offline-edits.md)
