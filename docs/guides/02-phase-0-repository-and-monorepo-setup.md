[← Prerequisites](01-prerequisites.md) · [Contents](README.md) · [Phase 1 — Database and core types →](03-phase-1-database-and-core-types.md)

# Phase 0 — Repository and monorepo setup

**On this page:** [0.1 Create the repository](#01-create-the-repository) · [0.2 Folder layout](#02-folder-layout) · [0.3 Root `package.json`](#03-root-packagejson) · [0.4 Shared TypeScript settings — `tsconfig.base.json`](#04-shared-typescript-settings--tsconfigbasejson) · [0.5 Lint and format — `biome.json`](#05-lint-and-format--biomejson) · [0.6 Create the TypeScript packages](#06-create-the-typescript-packages) · [0.7 Create the web app (SvelteKit 3)](#07-create-the-web-app-sveltekit-3) · [0.8 Create the worker app](#08-create-the-worker-app) · [0.9 Environment variables — `.env.example`](#09-environment-variables--envexample) · [0.10 Git ignore and first commit](#010-git-ignore-and-first-commit) · [0.11 First CI workflow — `.github/workflows/ci.yml`](#011-first-ci-workflow--githubworkflowsciyml) · [Done when](#done-when)

Phase 0 produces an empty but fully wired Bun-workspaces monorepo: two apps, five packages, one Python service, shared TypeScript settings, lint, format, tests and a first CI run.

## 0.1 Create the repository

```bash
mkdir gacha-planner && cd gacha-planner
git init
mkdir -p apps packages/adapters services docs data
```

Create the GitHub repository (`gh repo create gacha-planner --private --source=. --remote=origin`) or add the remote by hand.

## 0.2 Folder layout

```text
gacha-planner/
├─ apps/
│  ├─ web/            SvelteKit 3 UI + JSON API + iCal feed
│  └─ worker/         scheduler, sync jobs, notifier, OCR (runs the packages)
├─ packages/
│  ├─ core/           shared types: Character, Weapon, Banner, Event, Provenance…
│  ├─ db/             Drizzle schema, migrations, query helpers (bun:sqlite)
│  ├─ engine/         pure functions: scoring, odds, simulator, farming…
│  ├─ http/           polite fetch: rate limits, caching, user agent, retries
│  └─ adapters/
│     ├─ zzz/         ZZZ sources → normalised records
│     └─ _template/   copy this to add a game (Phase 10)
├─ services/
│  └─ hoyo-sidecar/   Python + uv + FastAPI + genshin.py
├─ data/              local dev database and caches (git-ignored)
├─ docs/              this guide, ADRs, source notes
└─ docker/            Dockerfiles, compose files, Unraid template (Phase 12)
```

## 0.3 Root `package.json`

```json
{
  "name": "gacha-planner",
  "private": true,
  "type": "module",
  "workspaces": ["apps/*", "packages/*", "packages/adapters/*"],
  "scripts": {
    "dev": "bun run --filter '@gp/web' dev & bun run --filter '@gp/worker' dev",
    "test": "bun test",
    "lint": "biome check .",
    "format": "biome format --write .",
    "typecheck": "tsc -b && bun run --filter '@gp/web' check",
    "db:generate": "bun run --filter '@gp/db' generate",
    "db:migrate": "bun run --filter '@gp/db' migrate"
  },
  "devDependencies": {
    "@biomejs/biome": "^2",
    "@types/bun": "latest",
    "typescript": "^6"
  }
}
```

Run `bun install` once the first workspace exists (step 0.6).

## 0.4 Shared TypeScript settings — `tsconfig.base.json`

```json
{
  "compilerOptions": {
    "target": "ES2023",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "verbatimModuleSyntax": true,
    "skipLibCheck": true,
    "types": ["bun"]
  }
}
```

Each package's own `tsconfig.json` is `{ "extends": "../../tsconfig.base.json", "include": ["src", "test"] }` (one more `../` for adapters).

## 0.5 Lint and format — `biome.json`

```json
{
  "files": { "includes": ["**", "!**/.svelte-kit", "!**/build", "!data", "!services"] },
  "formatter": { "indentStyle": "tab", "lineWidth": 110 },
  "linter": { "rules": { "recommended": true } },
  "javascript": { "formatter": { "quoteStyle": "single" } }
}
```

The Python service uses Ruff instead (configured in [Phase 4](06-phase-4-hoyolab-sidecar.md)).

## 0.6 Create the TypeScript packages

Every package has the same shape. Do this for `core`, `db`, `engine`, `http` and `adapters/zzz`:

```bash
mkdir -p packages/core/src packages/core/test
```

`packages/core/package.json`:

```json
{
  "name": "@gp/core",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" }
}
```

Bun and Vite both import TypeScript source directly, so packages need no build step. Name them `@gp/core`, `@gp/db`, `@gp/engine`, `@gp/http`, `@gp/adapter-zzz`. Add internal dependencies with `"@gp/core": "workspace:*"`.

Set the internal dependencies now so no later phase has to rewire them:

| Package | Depends on |
| --- | --- |
| `@gp/core` | nothing |
| `@gp/http` | nothing |
| `@gp/db` | `@gp/core` |
| `@gp/engine` | `@gp/core` |
| `@gp/adapter-zzz` | `@gp/core`, `@gp/http` |
| `@gp/worker` | all of the above |
| `@gp/web` | `@gp/core`, `@gp/db`, `@gp/engine` |

`packages/core/src/index.ts` starts as one line so imports resolve:

```ts
// Shared, game-neutral domain types. Filled in during Phase 1.
export {};
```

## 0.7 Create the web app (SvelteKit 3)

```bash
cd apps
bunx sv@latest create web --template minimal --types ts --no-add-ons --install bun
cd web
bun add -d @sveltejs/adapter-node tailwindcss @tailwindcss/vite
bun remove @sveltejs/adapter-auto
```

SvelteKit 3 keeps its config inside the Vite plugin, and the `#lib` import alias comes from `package.json` `imports` (the old `$lib` alias is gone). Rename the package to `@gp/web` in `apps/web/package.json`, then replace `apps/web/vite.config.ts`:

```ts
// Vite config for the web app. SvelteKit 3 takes its options here instead of svelte.config.js.
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			// Runes everywhere in our own code; libraries decide for themselves.
			compilerOptions: {
				runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true)
			},
			// adapter-node produces a standalone server we run with Bun in Docker.
			adapter: adapter({ out: 'build' })
		})
	]
});
```

Create `apps/web/src/app.css` with `@import 'tailwindcss';` and import it from `src/routes/+layout.svelte`. Run `bun run dev` and open http://localhost:5173 to see the starter page.

## 0.8 Create the worker app

```bash
mkdir -p apps/worker/src
```

`apps/worker/package.json` names it `@gp/worker`, depends on `@gp/core`, `@gp/db`, `@gp/engine`, `@gp/http`, `@gp/adapter-zzz` (all `workspace:*`) and has `"dev": "bun --watch src/main.ts"` and `"start": "bun src/main.ts"`. `src/main.ts` prints `worker up` for now.

## 0.9 Environment variables — `.env.example`

```bash
# Where SQLite, snapshots and the icon cache live (a Docker volume in production)
DATA_DIR=./data
# 32-byte key, base64, for encrypting HoYoLAB cookies and other secrets: `openssl rand -base64 32`
APP_SECRET=
# Time zone for schedules (check-in time, digests)
TZ=America/Chicago
# Internal URL of the Python sidecar
SIDECAR_URL=http://localhost:8787
# Public base URL (used in iCal links and alert buttons)
PUBLIC_BASE_URL=http://localhost:5173
# Alerts (Phase 7)
DISCORD_WEBHOOK_URL=
SMTP_URL=smtp://user:pass@smtp.example.com:587
ALERT_EMAIL_TO=
# AI assist (Phase 9; leave empty to disable)
ANTHROPIC_API_KEY=
OLLAMA_URL=
# Internal URL of the worker's job API (used by the web app from Phase 6)
WORKER_URL=http://localhost:8788
# Shared secret for the worker's internal job API (used from Phase 3): openssl rand -hex 24
WORKER_TOKEN=
# Shared secret between worker/web and the Python sidecar (used from Phase 4)
SIDECAR_TOKEN=
```

Copy it to `.env`. Bun loads `.env` automatically for both apps.

## 0.10 Git ignore and first commit

`.gitignore`:

```text
node_modules/
.svelte-kit/
build/
data/
.env
.venv/
__pycache__/
*.sqlite*
```

Commit with Conventional Commit messages (`feat:`, `fix:`, `chore:`, `docs:`) so changelogs and version tags stay easy later:

```bash
bun install
git add -A && git commit -m "chore: scaffold monorepo"
git push -u origin main
```

## 0.11 First CI workflow — `.github/workflows/ci.yml`

```yaml
name: ci
on: [push, pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: oven-sh/setup-bun@v2
      - run: bun install --frozen-lockfile
      - run: bun run lint
      - run: bun run typecheck
      - run: bun test
```

[Phase 4](06-phase-4-hoyolab-sidecar.md) adds a Python job and [Phase 12](17-phase-12-containers-ci-releases-and-unraid.md) adds image builds.

## Done when

- [ ] `bun install` succeeds at the root.
- [ ] `bun run dev` serves the SvelteKit starter and prints `worker up`.
- [ ] `bun run lint`, `bun run typecheck` and `bun test` pass (no tests yet is fine).
- [ ] The CI workflow is green on GitHub.

---

[← Prerequisites](01-prerequisites.md) · [Contents](README.md) · [Phase 1 — Database and core types →](03-phase-1-database-and-core-types.md)
