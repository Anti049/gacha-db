# Deploying on Unraid

Phase 12 of the [development guide](guides/17-phase-12-containers-ci-releases-and-unraid.md). Three images run
from one compose file: **web** (the only one with a port), **worker** (schedules, alerts, the internal job
API) and **sidecar** (HoYoLAB). One folder holds all data.

## Releases and images

`main` is always deployable. To release:

1. Add a section `## vX.Y.Z (date)` to `CHANGELOG.md` and push it.
2. Push the tag: `git tag v0.1.0 && git push origin v0.1.0`.

The release workflow builds `ghcr.io/anti049/gacha-planner-{web,worker,sidecar}` for linux/amd64, tags them
`vX.Y.Z` and `latest`, and creates a GitHub Release from that changelog section. Running the workflow by hand
(Actions → release → Run workflow) only checks that the three images build.

New GHCR packages are private. Either make them public (each package's settings on GitHub), or log in once on
the server with a token that has `read:packages`: `docker login ghcr.io -u Anti049`.

## First install

1. Install **Docker Compose Manager** from Community Applications.
2. Create the data folder and give it to Unraid's default user:
   ```bash
   mkdir -p /mnt/user/appdata/gacha-planner && chown 99:100 /mnt/user/appdata/gacha-planner
   ```
3. Add a compose stack named `gacha-planner`. Paste `docker/compose.yml` as its compose file and a copy of
   `.env.example` as its `.env`, then fill in at least:
   - `APP_SECRET`: `openssl rand -base64 32` (encrypts HoYoLAB cookies; keep a copy outside the server).
   - `WORKER_TOKEN` and `SIDECAR_TOKEN`: `openssl rand -hex 24` each.
   - `PUBLIC_BASE_URL`: the address you will open the app at.
   - `TZ`: your time zone (check-in and digest times).
4. Compose up. The worker creates and migrates the database on its first start.
5. Open the app and create your account (the first account is the admin), then sign in to HoYoLAB on
   Accounts. The first roster sync starts at once.

The `.env` holds secrets: keep it readable only by root (`chmod 600`), and never commit it.

## HTTPS and remote access

Push notifications, secure cookies and phone access need HTTPS.

**Cloudflare Tunnel (no open ports).** The compose file has a `tunnel` service behind a profile.

1. Move the domain's DNS to Cloudflare (the free plan is enough).
2. Zero Trust → Networks → Tunnels → Create a tunnel (Cloudflared). Put its token in `.env` as `TUNNEL_TOKEN`.
3. In the compose file, delete `web`'s `ports:` line: the tunnel reaches `web` over the compose network, and with
   no published port nobody on your LAN can send `web` forged forwarding headers.
4. In the tunnel's public hostnames, map `gacha-db.moe` and `*.gacha-db.moe` to `http://web:3000`, leaving
   "HTTP Host Header" empty. If no wildcard DNS record appears, add a proxied CNAME `*` → `<TUNNEL_ID>.cfargotunnel.com`.
5. SSL/TLS → Edge Certificates → turn on **Always Use HTTPS**, and add a Request Header Transform Rule that sets
   `x-gp-proto: https` on every request.
6. In `.env`: `PUBLIC_ROOT_DOMAIN=gacha-db.moe`, `PUBLIC_BASE_URL=https://gacha-db.moe`,
   `PROTOCOL_HEADER=x-gp-proto`, `ADDRESS_HEADER=cf-connecting-ip`; leave `ORIGIN` and `HOST_HEADER` empty.
7. Start with the tunnel: `docker compose --profile tunnel up -d` (Compose Manager: add `--profile tunnel` to the
   stack's up command).
8. Check: open `https://zzz.gacha-db.moe/settings` and save any setting. "Cross-site POST form submissions are
   forbidden" means the host or protocol header is wrong: recheck steps 4 to 6.

If you put Cloudflare Access in front, add bypass rules for `/api/ical/*` and the gacha-dailies webhook path:
both have their own tokens.

**Your own reverse proxy (SWAG, Nginx Proxy Manager, Caddy).** Proxy the domain (and `*.<domain>` for the
per-game subdomains) to `<unraid-ip>:3000` with a DNS-challenge certificate. With one address, set
`ORIGIN=PUBLIC_BASE_URL=https://…`. With subdomains, leave `ORIGIN` empty and set `PUBLIC_ROOT_DOMAIN`,
`PROTOCOL_HEADER=x-forwarded-proto` and `HOST_HEADER=x-forwarded-host`, and keep port 3000 reachable only
from the proxy.

**Tailscale.** For access from your own devices only: the Tailscale plugin with `tailscale serve`, and
`ORIGIN`/`PUBLIC_BASE_URL` set to the `https://…ts.net` address.

## Upgrades

Push a new tag, then set `TAG` in `.env` to it (or keep `latest`) and pull + up the stack. Migrations run when
the worker starts. The `backup` job copies the database every night at 03:00 into `backups/` in the data
folder; docs/running.md covers restoring it, monitoring and the patch-day routine.

## What is reachable

Only `web` publishes a port (or none, with the tunnel). The worker's job API (8788) and the sidecar (8787) are
on the compose network only; each also checks a bearer token. All three images have health checks, so
`docker ps` shows `healthy` once they are up.
