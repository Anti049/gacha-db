# Testing

Phase 11 of the [development guide](guides/16-phase-11-testing.md). Every layer runs without the network
except the nightly live checks.

| Layer | Command | Where |
| --- | --- | --- |
| Unit and fixture tests | `bun test` | `packages/*/test`, `apps/worker/test` |
| Coverage gates (90% engine, 80% ZZZ adapter, package totals) | `bun run coverage` | `scripts/coverage-gate.ts` |
| Sidecar (80% coverage gate) | `cd services/hoyo-sidecar && uv run pytest --cov` | `services/hoyo-sidecar/tests` |
| Svelte components (Vitest, jsdom) | `cd apps/web && bun run test:components` | `apps/web/src/**/*.test.ts` |
| End-to-end journeys (Playwright) | `cd apps/web && bunx playwright install chromium && bun run test:e2e` | `apps/web/e2e` |
| Live source checks (nightly in CI) | `bun test ./packages/adapters/zzz/test/live/sources.live.ts` | `packages/adapters/zzz/test/live` |

## The fixture router and the seeded database

`packages/adapters/zzz/test/fixture-fetch.ts` answers every ZZZ source's URLs from the saved responses in
`test/fixtures`; `useFetch()` from `@gp/http` plugs it in (and skips the polite gaps). The source tests run each
source's real `run()` through it, and `bun run seed:test` uses it to build a database at `DATA_DIR`
(default `./data/test`) with the real sync, merge and engine code, plus a sample profile ("Test profile") with
a roster taken from the most-used teams in the saved stats. The seed lives in `apps/worker/scripts/` rather than
`packages/db` because it needs the adapters and the worker's sync, which `@gp/db` must not depend on.

The saved notices date their banners in December 2026, so the seed moves the newest agent banner to run from
two days ago to twelve days ahead: "on air" then means the same thing whenever the tests run.

## End-to-end setup

`apps/web/playwright.config.ts` starts three servers on ports 4173–4175: the mock sidecar
(`e2e/mock-sidecar.ts`: captcha → email code → linked), the seed followed by the worker with `GP_SCHEDULE=off`
(run API only, so an admin save can re-merge without any scheduled job reaching a source), and the built web
app. `e2e/first-run.setup.ts` creates the first account (the admin, which takes over the seeded profile) and
saves its session for the journeys in `e2e/journeys.spec.ts`. Set `PW_REUSE=1` to reuse servers you started.

## Nightly live checks

`.github/workflows/nightly.yml` runs the live file at 09:00 UTC. On failure it opens an issue labelled
`source-check`, or comments on the open one. The checks read public endpoints only; account calls never run in
CI (the sidecar's `tests/live_check.py` stays manual).
