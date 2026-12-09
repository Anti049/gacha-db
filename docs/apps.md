# The apps (Windows, macOS, Linux, Android, iOS)

The apps in `apps/native` are a thin Tauri shell around your own server. When the server is reachable they
show the normal web pages; when it isn't they show a read-only **local copy** (Dashboard, Roster, Agent,
Team, Pulls, Database, Search) that they refresh in the background. Nothing in the apps talks to HoYoLAB:
the cookies stay on the server.

## What only your server can do inside the app

Native features (notifications, tray, shortcuts, biometric lock, QR scanning, the local copy) are granted
to a fixed list of servers chosen **when the app is built**: `GP_SERVERS`, comma-separated `https://`
addresses with no path (default `https://gacha-db.moe`). Typing another address into the app opens it as a
plain page with no native access. `bun run tauri:prep` (run automatically before `tauri dev`/`tauri build`)
turns the list into `src-tauri/capabilities/server-*.json` and `src/lib/servers.json`.

## Building on your own machine

You don't need to know Rust: Tauri's CLI does the Rust part.

1. Install Rust with [rustup](https://rustup.rs) and the
   [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your system (Windows: the "Desktop
   development with C++" build tools and WebView2, already present on Windows 11; macOS: Xcode command line
   tools; Linux: `libwebkit2gtk-4.1-dev` and friends).
2. From the repo root: `bun install`.
3. In `apps/native`:
   - `GP_SERVERS=https://your.server bun run tauri:dev` opens a development window (PowerShell:
     `$env:GP_SERVERS="https://your.server"; bun run tauri:dev`).
   - `bun run tauri:build` makes an installer in `src-tauri/target/release/bundle/`.

## Releases and self-updates

Pushing a `vX.Y.Z` tag builds the Windows, macOS and Linux apps in GitHub Actions and attaches the
installers to the release (`.github/workflows/release.yml`). Running the workflow by hand builds them as
downloadable workflow artifacts instead.

Self-updates need a signing key pair. Do this once:

1. `cd apps/native && bunx tauri signer generate -w ~/.tauri/gacha-planner.key` and choose a password.
   **Keep the private key file and password out of the repo**; lose them and installed apps can't update.
2. In the GitHub repo, Settings → Secrets and variables → Actions:
   - secret `TAURI_SIGNING_PRIVATE_KEY`: the contents of `~/.tauri/gacha-planner.key`
   - secret `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: its password
   - variable `TAURI_UPDATER_PUBKEY`: the contents of `~/.tauri/gacha-planner.key.pub`
   - optional variable `GP_SERVERS`: your server list
3. Tag a release. The workflow then also uploads `latest.json`, which the desktop apps check each time they
   start: a new version downloads in the background, then an "Update ready — Restart now" notice installs it.

Without these the apps still build; they just tell you to download new versions yourself. The macOS and
Windows builds are not code-signed, so the first launch shows the usual "unidentified developer" /
SmartScreen prompt.

## Phones (Android and iOS)

The mobile projects aren't committed because they are generated and large. Once, in `apps/native`:

- Android: install Android Studio, the SDK and NDK ([guide](https://tauri.app/start/prerequisites/#android)),
  then `bunx tauri android init`, then `bun run tauri:prep && bunx tauri android build` (or `android dev`
  with a phone connected).
- iOS (macOS only): Xcode, then `bunx tauri ios init` and `bunx tauri ios build`. Installing on your own
  phone needs a (free) Apple developer account set in Xcode.

## Signing in on a phone: pairing

Typing a password on a phone is fiddly, so:

1. On the web, Settings → Devices → **Pair a phone**. A QR code appears; it works once, for 5 minutes.
2. In the app's first screen, choose **Pair with a QR code**, then **Scan the QR code**.

The app only accepts codes that point at one of its `GP_SERVERS`. It then gets its own device token
(stored hashed on the server); remove the device in Settings → Devices to cut it off.

## Editing while offline

Offline, these still work and are sent the next time you press **Update** (or open the live app):

| What | Offline | If it was also changed on the web |
| --- | --- | --- |
| Wishlist (wanted, planned) | Agent page buttons | The newer change wins |
| Saved teams | Save, assign, delete on Team Builder | The newer change wins; a delete beats an edit; new teams from both sides are all kept |
| Goals | Add (agent page or Goals), remove | The newer change wins; a delete beats an edit |

Changes show at once, marked "not sent yet". After an Update the banner says how many were sent and
whether any conflicted (**View** shows which side was kept). A change the server refuses stays in
**Offline changes** with Retry and Discard. Sending twice never applies anything twice, and a device whose
clock is wrong doesn't win conflicts it shouldn't: the server corrects its times.

Everything else (syncing, HoYoLAB actions, admin data, AI, synergy rules, which are shared and reviewed
data) needs the server.

## What the server exposes for the apps

All under `/api/app/`, authenticated with the device token (`Authorization: Bearer …`) except the
handshake: `handshake` (versions), `devices` (register from a signed-in session), `snapshot` (the local
copy, with ETag/304), `icons/<kind>/<file>`, `summary` (tray), `alerts` (unread notifications), `changes` (offline edits, `POST { deviceNow, changes }`). The snapshot
never contains cookies, passwords or other profiles' data (`apps/web/test/app-api.test.ts` checks this).
