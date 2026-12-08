[← Phase 11 — Testing](16-phase-11-testing.md) · [Contents](README.md) · [Phase 12B — Desktop and mobile apps (Tauri) →](18-phase-12b-desktop-and-mobile-apps.md)

# Phase 12 — Containers, CI releases and Unraid

**On this page:** [12.1 Web image — `docker/web.Dockerfile`](#121-web-image--dockerwebdockerfile) · [12.2 Worker image — `docker/worker.Dockerfile`](#122-worker-image--dockerworkerdockerfile) · [12.3 Sidecar image — `docker/sidecar.Dockerfile`](#123-sidecar-image--dockersidecardockerfile) · [12.4 Compose — `docker/compose.yml`](#124-compose--dockercomposeyml) · [12.5 Release workflow — `.github/workflows/release.yml`](#125-release-workflow--githubworkflowsreleaseyml) · [12.6 Install on Unraid](#126-install-on-unraid) · [12.7 HTTPS and remote access](#127-https-and-remote-access) · [12.8 Upgrades](#128-upgrades) · [Done when](#done-when)

Phase 12 packages the three services as images, builds them in GitHub Actions on every version tag, and runs them on Unraid with one compose file, a data volume and HTTPS through a reverse proxy.

## 12.1 Web image — `docker/web.Dockerfile`

```dockerfile
# Build stage: install the whole workspace (web imports packages as source) and build SvelteKit.
FROM oven/bun:1.4 AS build
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile && bun run --filter '@gp/web' build

# Run stage: adapter-node output plus workspace packages it imports at runtime.
FROM oven/bun:1.4-slim
WORKDIR /app
COPY --from=build /app/apps/web/build ./apps/web/build
COPY --from=build /app/apps/web/package.json ./apps/web/
COPY --from=build /app/packages ./packages
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
USER bun
CMD ["bun", "apps/web/build/index.js"]
```

adapter-node needs `ORIGIN` set to the public URL (for example `https://gacha.example.com`) or form actions fail its origin check; set it in compose.

With per-game subdomains ([6.12](08-phase-6-web-app.md#612-per-game-subdomains)) one `ORIGIN` cannot cover every host. Leave it unset and set `PROTOCOL_HEADER=x-forwarded-proto` and `HOST_HEADER=x-forwarded-host` instead, so each request's origin is the host the browser asked for. Only do this behind a proxy that sets those headers ([12.7](#127-https-and-remote-access)): anyone who can reach port 3000 directly could otherwise send their own.

## 12.2 Worker image — `docker/worker.Dockerfile`

```dockerfile
# Worker: Bun + Tesseract for OCR. sharp ships prebuilt binaries for linux-x64.
FROM oven/bun:1.4-slim
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr ca-certificates \
	&& rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile --production
USER bun
HEALTHCHECK --interval=60s CMD bun -e "fetch('http://localhost:8788/health').then(r=>process.exit(r.ok?0:1))"
CMD ["bun", "apps/worker/src/main.ts"]
```

Add a `.dockerignore` with `node_modules`, `data`, `.svelte-kit`, `build`, `.env`, `.git` and `services/**/.venv`.

## 12.3 Sidecar image — `docker/sidecar.Dockerfile`

```dockerfile
# Sidecar: uv installs the locked environment; uvicorn serves FastAPI.
FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim
WORKDIR /app
COPY services/hoyo-sidecar/pyproject.toml services/hoyo-sidecar/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY services/hoyo-sidecar/src ./src
RUN useradd -r app && chown -R app /app
USER app
CMD ["uv", "run", "--no-sync", "uvicorn", "sidecar.main:app", "--app-dir", "src", "--host", "0.0.0.0", "--port", "8787"]
```

## 12.4 Compose — `docker/compose.yml`

```yaml
# Three services on a private network; only web publishes a port.
name: gacha-planner
services:
  web:
    image: ghcr.io/<you>/gacha-planner-web:${TAG:-latest}
    env_file: .env
    environment: { ORIGIN: "${PUBLIC_BASE_URL}", DATA_DIR: /data }
    volumes: ["${APPDATA:-/mnt/user/appdata/gacha-planner}:/data"]
    ports: ["3000:3000"]
    depends_on: [worker]
    restart: unless-stopped
  worker:
    image: ghcr.io/<you>/gacha-planner-worker:${TAG:-latest}
    env_file: .env
    environment: { DATA_DIR: /data, SIDECAR_URL: "http://sidecar:8787" }
    volumes: ["${APPDATA:-/mnt/user/appdata/gacha-planner}:/data"]
    depends_on: [sidecar]
    restart: unless-stopped
  sidecar:
    image: ghcr.io/<you>/gacha-planner-sidecar:${TAG:-latest}
    environment: { SIDECAR_TOKEN: "${SIDECAR_TOKEN}" }
    restart: unless-stopped
```

The web app reaches the worker at `http://worker:8788` (set `WORKER_URL` in `.env`). Keep `.env` next to the compose file on the server, readable only by root.

## 12.5 Release workflow — `.github/workflows/release.yml`

Trunk-based: `main` is always deployable; pushing a tag `vX.Y.Z` builds and publishes images; `CHANGELOG.md` is written by hand under a heading per version before tagging.

```yaml
name: release
on: { push: { tags: ['v*'] } }
permissions: { contents: write, packages: write }
jobs:
  images:
    runs-on: ubuntu-latest
    strategy: { matrix: { svc: [web, worker, sidecar] } }
    steps:
      - uses: actions/checkout@v4
      - uses: docker/setup-buildx-action@v3
      - uses: docker/login-action@v3
        with: { registry: ghcr.io, username: '${{ github.actor }}', password: '${{ secrets.GITHUB_TOKEN }}' }
      - uses: docker/build-push-action@v6
        with:
          file: docker/${{ matrix.svc }}.Dockerfile
          push: true
          tags: |
            ghcr.io/${{ github.repository_owner }}/gacha-planner-${{ matrix.svc }}:${{ github.ref_name }}
            ghcr.io/${{ github.repository_owner }}/gacha-planner-${{ matrix.svc }}:latest
          cache-from: type=gha
          cache-to: type=gha,mode=max
```

Add a final job that creates a GitHub Release with the matching section of `CHANGELOG.md` as its notes. Make the GHCR packages private or public in the package settings.

## 12.6 Install on Unraid

1. Install the **Docker Compose Manager** plugin from Community Applications.
2. Create `/mnt/user/appdata/gacha-planner/` and a compose stack named `gacha-planner`; paste `compose.yml` and your `.env` (with fresh `APP_SECRET`, `WORKER_TOKEN`, `SIDECAR_TOKEN`).
3. If the images are private, run `docker login ghcr.io` once on the server with a token that has `read:packages`.
4. Compose up. The worker migrates the database on start; open `http://<unraid-ip>:3000` and create your user ([Phase 8](10-phase-8-app-sign-in-profiles-security.md)).
5. Sign in to HoYoLAB on the Accounts page. The first roster sync starts at once.

## 12.7 HTTPS and remote access

Push notifications, Secure cookies and phone access need HTTPS. Pick one:

| Option | How |
| --- | --- |
| Reverse proxy you already run (SWAG, Nginx Proxy Manager, Caddy) | Proxy `gacha.<your-domain>` to `<unraid-ip>:3000`, certificate by DNS challenge so it works without opening ports |
| Tailscale | Install the Tailscale plugin; use `tailscale serve` or MagicDNS with HTTPS certificates for access from your devices only |

Set `PUBLIC_BASE_URL` and `ORIGIN` to the HTTPS address and restart. Do not expose the app to the open internet without the [Phase 8](10-phase-8-app-sign-in-profiles-security.md) sign-in, and prefer Tailscale if you do not need others to reach it.

**Per-game subdomains ([6.12](08-phase-6-web-app.md#612-per-game-subdomains)).** Proxy the bare domain and `*.<your-domain>` to the same `<unraid-ip>:3000`, with one wildcard certificate (wildcards need the DNS challenge, which this setup already uses). Make the proxy send `X-Forwarded-Host` and `X-Forwarded-Proto`; SWAG, Nginx Proxy Manager and Caddy forward them by default or with one line. Set `PUBLIC_ROOT_DOMAIN` to the root (`gacha-db.moe`) and `PUBLIC_BASE_URL` to `https://gacha-db.moe`, and leave `ORIGIN` unset ([12.1](#121-web-image--dockerwebdockerfile)). Keep port 3000 reachable only from the proxy.

**Cloudflare Tunnel (no open ports, no certificates to manage).** A third option beside your own proxy and Tailscale: a `cloudflared` container makes outbound connections to Cloudflare, which serves your domain with its certificate, CDN and DDoS protection and hands requests to `web` through the tunnel. Nothing on your router is opened, and it works with the per-game subdomains ([6.12](08-phase-6-web-app.md#612-per-game-subdomains)).

1. Move your domain's DNS to Cloudflare (the free plan is enough).
2. In the Cloudflare dashboard: Zero Trust → Networks → Tunnels → Create a tunnel → Cloudflared. Copy the token into `.env` as `TUNNEL_TOKEN` (never into the repo).
3. Add the tunnel to `docker/compose.yml` ([12.4](#124-compose--dockercomposeyml)) and **remove `web`'s `ports:` line**: the tunnel reaches `web` over the compose network, and with no published port nobody on your LAN can send `web` forged forwarding headers.

```yaml
  # Cloudflare Tunnel: outbound-only; Cloudflare forwards gacha-db.moe and *.gacha-db.moe to web:3000.
  tunnel:
    image: cloudflare/cloudflared:latest
    command: tunnel --no-autoupdate run
    environment: { TUNNEL_TOKEN: "${TUNNEL_TOKEN}" }
    depends_on: [web]
    restart: unless-stopped
```

4. In the tunnel's public hostnames, map `gacha-db.moe` and `*.gacha-db.moe` to `http://web:3000`, leaving “HTTP Host Header” empty so the host the browser asked for reaches the app. If the dashboard does not create the wildcard DNS record, add a proxied CNAME `*` pointing to `<TUNNEL_ID>.cfargotunnel.com`. Cloudflare's free certificate covers the root and one level of subdomains, which is exactly 6.12's hosts.
5. Tell the app the visitor used HTTPS. Cloudflare's `X-Forwarded-Proto` describes the hop from Cloudflare to your server (by default `http`), so don't rely on it: turn on SSL/TLS → Edge Certificates → **Always Use HTTPS**, then add a Request Header Transform Rule that sets `x-gp-proto: https` on every request. In `.env`: `PROTOCOL_HEADER=x-gp-proto`, `ADDRESS_HEADER=cf-connecting-ip` (the visitor's IP, for the sign-in rate limit in 8.2), and leave `HOST_HEADER` and `ORIGIN` unset.
6. Check: open `https://zzz.gacha-db.moe/settings` and save any setting. “Cross-site POST form submissions are forbidden” means the host or protocol header is wrong; recheck steps 4 and 5.

From home you then also reach the app through Cloudflare; keep Tailscale if you want a path that does not leave your network. Cloudflare Access can put a Cloudflare sign-in in front of everything; if you use it, add bypass rules for `/api/ical/*` ([6.8](08-phase-6-web-app.md#68-calendar-and-ical-feed)) and the gacha-dailies webhook path (9B), which have their own tokens.

## 12.8 Upgrades

Tag a release, then on Unraid set `TAG` to the new version (or keep `latest`) and pull + up the stack. Migrations run on worker start; a backup was taken at 03:00 by the `backup` job, and [Phase 13](20-phase-13-running-it-backups-monitoring-patch.md) covers restoring it.

## Done when

- [ ] Pushing `v0.1.0` builds three images in GHCR and a GitHub Release.
- [ ] The stack runs on Unraid, survives a server reboot and keeps its data.
- [ ] The app opens over HTTPS from your phone; push notifications work there.
- [ ] Only port 3000 (or the proxy) is reachable; the worker and sidecar are not.

---

[← Phase 11 — Testing](16-phase-11-testing.md) · [Contents](README.md) · [Phase 12B — Desktop and mobile apps (Tauri) →](18-phase-12b-desktop-and-mobile-apps.md)
