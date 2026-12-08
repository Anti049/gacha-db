[← Phase 10 — More games](15-phase-10-more-games.md) · [Contents](README.md) · [Phase 12 — Containers, CI releases and Unraid →](17-phase-12-containers-ci-releases-and-unraid.md)

# Phase 11 — Testing

**On this page:** [11.1 The test layers](#111-the-test-layers) · [11.2 A seeded test database](#112-a-seeded-test-database) · [11.3 Component tests](#113-component-tests) · [11.4 End-to-end with Playwright](#114-end-to-end-with-playwright) · [11.5 Nightly live checks](#115-nightly-live-checks) · [11.6 Coverage gates](#116-coverage-gates) · [Done when](#done-when)

Every phase so far wrote unit and fixture tests as it went. Phase 11 adds the layers that need the whole app running: end-to-end browser tests, nightly checks against the live sources, and coverage gates in CI.

## 11.1 The test layers

| Layer | Tool | Where | Runs |
| --- | --- | --- | --- |
| Unit (engine, merge, crypto, parsers) | `bun test` | `packages/*/test` | Every push |
| Fixture (each source against saved responses) | `bun test` | `packages/adapters/*/test/fixtures` | Every push |
| Sidecar | `pytest` with a fake client | `services/hoyo-sidecar/tests` | Every push |
| Component (Svelte) | Vitest + `@testing-library/svelte` | `apps/web/src/**/*.test.ts` | Every push |
| End-to-end | Playwright | `apps/web/e2e` | Every push, against a seeded database |
| Live source checks | `bun test --grep live` | `packages/adapters/*/test/live` | Nightly in CI |

## 11.2 A seeded test database

Add `packages/db/src/seed-test.ts`: it migrates a fresh database at `DATA_DIR=./data/test` and loads every adapter's fixtures through the real normalise and merge code (no network), plus a fake profile, roster and wishlist. E2E and component tests all use it, so they see realistic data with fixed results.

## 11.3 Component tests

```bash
cd apps/web
bun add -d vitest @testing-library/svelte jsdom
```

Test the parts with logic: `ScoreBreakdown` (parts add up, clashes flagged), `OddsTable` (matches `featuredOdds`), the min-score slider and paging, `ProvenanceBadge` (one test per confidence).

## 11.4 End-to-end with Playwright

```bash
bun add -d @playwright/test
bunx playwright install --with-deps chromium
```

`playwright.config.ts` starts the built web app against the seeded database (`webServer: { command: 'bun run build && bun build/index.js', env: { DATA_DIR: './data/test' } }`). Write one spec per user journey:

1. First run: create a user, sign in, see the hub.
2. Mark an agent wanted; the Dashboard shows it under upcoming banners.
3. Team Builder: raise the minimum score, page through, toggle clashes, save a team, check its order.
4. Pulls: change pity, see the odds table change.
5. Goals: add a goal and inventory, see the farming plan.
6. Accounts stepper with a mocked sidecar (a small Bun server returning `captcha`, then `email_code`, then `done`).
7. Settings: toggle beta, see BETA badges on the Meta page. Admin: enter a fallback banner with an uploaded image and see it on the Calendar with a MANUAL badge.

Use role and label locators (`getByRole`, `getByLabel`), which also checks the accessibility work from 6.10.

## 11.5 Nightly live checks

One short test per source that fetches the real endpoint and checks the shape (required fields exist, counts are plausible: more than 40 ZZZ agents, at least one current banner). Run them on a schedule in GitHub Actions (`on: schedule: - cron: '0 9 * * *'`) and open an issue automatically on failure. This tells you a source changed before your users see stale data. Never run account calls in CI; the sidecar's live script stays manual.

## 11.6 Coverage gates

Require 90% line coverage for `@gp/engine` and 80% for adapters and the sidecar (`bun test --coverage`, `pytest --cov`). Add pytest-cov to the sidecar first (uv add --dev pytest-cov). The UI has no coverage gate; the E2E journeys cover it.

## Done when

- [ ] `bun test`, `pytest`, Vitest and Playwright all pass in CI on every push.
- [ ] The nightly live check runs, and breaking a fixture URL on purpose opens an issue.
- [ ] Coverage gates are enforced.

---

[← Phase 10 — More games](15-phase-10-more-games.md) · [Contents](README.md) · [Phase 12 — Containers, CI releases and Unraid →](17-phase-12-containers-ci-releases-and-unraid.md)
