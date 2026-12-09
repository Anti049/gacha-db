[← Appendix B — What each phase builds on](22-appendix-b-what-each-phase-builds-on.md) · [Contents](README.md) · [Appendix D — Sources →](24-appendix-d-sources.md)

# Appendix C — Environment variables

| Variable | Used by | Introduced |
| --- | --- | --- |
| `DATA_DIR` | web, worker | 0.9 |
| `APP_SECRET` | web, worker | 0.9 (used from 4.9) |
| `TZ` | worker | 0.9 |
| `SIDECAR_URL`, `SIDECAR_TOKEN` | worker, web, sidecar | 0.9 (used from 4.4) |
| `WORKER_URL`, `WORKER_TOKEN` | web, worker | 0.9 (used from 3.4) |
| `PUBLIC_BASE_URL` | web, worker | 0.9 |
| `DISCORD_WEBHOOK_URL`, `SMTP_URL`, `ALERT_EMAIL_TO` | worker | 0.9 (used from 7.3) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | web, worker | 7.5 |
| `MQTT_URL` | worker | 7.6 |
| `ANTHROPIC_API_KEY`, `OLLAMA_URL` | worker, web | 0.9 (used from 9.2) |
| `APP_SECRET_NEW` | worker CLI | 8.4 (only during rotation) |
| `DAILIES_URL`, `DAILIES_TOKEN` | worker, web | 9B.5 |
| `DAILIES_WEBHOOK_SECRET` | worker | 9B.4 |
| `DAILIES_PROFILE_ID` | worker | 9B.7 (optional: whose goals set the stamina target; default the first admin's profile) |
| `YOUTUBE_API_KEY` | worker | 9C.1 |
| `GP_WIKI`, `GP_WIKI_MAX_*`, `GP_ARTICLES_MAX`, `GP_YOUTUBE_OFFICIAL` | worker | 9C.3 (optional) |
| `GP_HOYOWIKI` | worker | 9D.1 (optional: `off` skips the extra HoYoWiki menus) |
| `ORIGIN` | web | 12.1 |
| `TAG`, `APPDATA` | compose | 12.4 |

[Phase 9B](12-phase-9b-controlling-the-daily-automation-vm.md) adds `DAILIES_URL`, `DAILIES_TOKEN` and `DAILIES_WEBHOOK_SECRET` (worker), and the same token and secret in gacha-dailies' own environment.

[Phase 9C](13-phase-9c-knowledge-hub-search-guides-activities.md) adds `YOUTUBE_API_KEY` (worker; without it no videos are read) and the optional `GP_WIKI=off`, `GP_WIKI_MAX_AGENTS`, `GP_WIKI_MAX_OUTFITS`, `GP_WIKI_MAX_STORY`, `GP_ARTICLES_MAX` and `GP_YOUTUBE_OFFICIAL` (the official channel id; default `UC2SpC8rL9LaeQriE4YNdyzA`, @ZZZ_Official).

[Phase 6](08-phase-6-web-app.md).12 adds `PUBLIC_ROOT_DOMAIN` (web, optional: unset keeps path URLs). [Phase 12](17-phase-12-containers-ci-releases-and-unraid.md).1 adds `PROTOCOL_HEADER` and `HOST_HEADER` (web), used instead of `ORIGIN` when subdomains are on.

The Cloudflare Tunnel option in 12.7 adds `TUNNEL_TOKEN` (compose) and sets `PROTOCOL_HEADER=x-gp-proto` and `ADDRESS_HEADER=cf-connecting-ip` (web). [Phase 12B](18-phase-12b-desktop-and-mobile-apps.md) adds `GP_SERVERS` (native builds) and the release secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (CI only).

---

[← Appendix B — What each phase builds on](22-appendix-b-what-each-phase-builds-on.md) · [Contents](README.md) · [Appendix D — Sources →](24-appendix-d-sources.md)

[Phase 9D](14-phase-9d-completeness-databases-endgame-archive-build.md) adds only the optional `GP_HOYOWIKI=off`. The interface language is a per-browser cookie (`gp_lang`), not an environment variable.

[Phase 12](17-phase-12-containers-ci-releases-and-unraid.md) adds the compose variables `TAG`, `APPDATA`, `PUID`, `PGID` and `TUNNEL_TOKEN`, and the web app's proxy settings `ORIGIN`, `PUBLIC_ROOT_DOMAIN`, `PROTOCOL_HEADER`, `HOST_HEADER` and `ADDRESS_HEADER` (see [docs/deploy.md](../deploy.md)). Phase 11 adds `GP_SCHEDULE=off` (worker without schedules, for tests and development).
