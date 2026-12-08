[Contents](README.md) · [Prerequisites →](01-prerequisites.md)

# Overview

**On this page:** [Rules every phase follows](#rules-every-phase-follows) · [Versions this guide was written against (December 7, 2026)](#versions-this-guide-was-written-against-december-7-2026) · [How to use this guide](#how-to-use-this-guide) · [What you will have at the end](#what-you-will-have-at-the-end)

This guide takes Gacha Planner from an empty folder to the feature-complete app shown in the mockup and the feature spreadsheet (features 1–52): a self-hosted SvelteKit app on your Unraid server that syncs game data by itself, imports your roster from HoYoLAB, recommends teams and pulls, plans farming, checks in daily and alerts you on Discord and email. Zenless Zone Zero is built first and in full; the other five games reuse the same pipeline through adapters.

## Rules every phase follows

- **No hand-maintained game data.** Every agent, banner, event, tier and team number comes from a sync. The only things a person types are their own choices (goals, wishlist, settings) and, for now, material inventory counts. The one exception is the admin fallback in [Phase 8](10-phase-8-app-sign-in-profiles-security.md): when a source fails, an admin can enter or correct game data by hand, labelled MANUAL, and synced data takes over again when the source returns.
- **Every value knows where it came from.** Each synced field carries a provenance record: source, fetch time and confidence (`official`, `ocr`, `estimate`, `community`, `beta`). The UI's OFFICIAL / OCR / EST badges and the source-health table read from it.
- **The engine is rule-based and pure.** Scores, odds and plans come from deterministic TypeScript with unit tests. AI only proposes rules for you to approve, explains results and answers questions by calling the engine.
- **Beta data is opt-in and labelled.** It lives in its own layer and never mixes silently with live data.
- **Fail soft.** If a source breaks, the last good snapshot keeps the app working and the source-health page says what broke.
- **Comment the code.** Every file and every non-obvious block gets a descriptive comment explaining why it exists, not just what it does.

**No forward dependencies.** Every step uses only what earlier steps built. When a later phase extends something (a new job, a new event subscriber, a UI for a setting), that later phase adds it; earlier phases never call code that does not exist yet. Where a step mentions a later phase, it is only saying who will consume its output.

## Versions this guide was written against (December 7, 2026)

| Piece | Version |
| --- | --- |
| Zenless Zone Zero | 3.4 (“The Finality of the Day”) |
| SvelteKit / Svelte / Vite | 3.5 / 5.60 / 8.4 |
| Bun | 1.4 |
| Node (for tooling that needs it) | 22 |
| Python / uv | 3.12 / current |
| genshin.py (HoYoLAB client) | 1.7.32 |

Newer versions are fine; where an API changed, the phase that uses it says what to look for.

## How to use this guide

1. Work the phases in order. Each ends with a **Done when** checklist; do not start the next phase until every box is ticked.
2. Commands are shown for a POSIX shell (macOS, Linux, Git Bash or WSL on Windows). Where Windows PowerShell differs, both are given.
3. File paths are relative to the repository root (`gacha-planner/`) unless they start with `/` or `~`.
4. Code blocks are complete files unless marked `// …existing code…`. Type them in, run them, read the comments.
5. Appendix A maps every feature in the spreadsheet to the phase that builds it, so you can track progress there.

## What you will have at the end

- Three containers: **web** (SvelteKit UI + API), **worker** (scheduler, sync, engine, notifier, OCR) and **hoyo-sidecar** (Python, HoYoLAB login and account calls), sharing one SQLite database.
- Per-game themed sections in the Akademiya style, with the ZZZ screens: Dashboard, Today, Agents, Team Builder, Agent detail, Endgame, Pulls & Resources, Goals & Farming, Calendar, Free S-Rank & Tiers, Meta & Patch; plus the hub, Accounts and Settings.
- Alerts on Discord, email, web push and Home Assistant; an iCal feed; daily check-in; code auto-redeem; AI-assisted rule review.

---

[Contents](README.md) · [Prerequisites →](01-prerequisites.md)
