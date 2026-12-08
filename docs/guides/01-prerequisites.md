[← Overview](00-overview.md) · [Contents](README.md) · [Phase 0 — Repository and monorepo setup →](02-phase-0-repository-and-monorepo-setup.md)

# Prerequisites

**On this page:** [Accounts](#accounts) · [Tools](#tools) · [Editor setup (VS Code)](#editor-setup-vs-code) · [Git identity](#git-identity) · [Done when](#done-when)

You need six tools installed and three accounts before [Phase 0](02-phase-0-repository-and-monorepo-setup.md); installing everything takes about 30 minutes.

## Accounts

| Account | Used for | Needed by |
| --- | --- | --- |
| GitHub | Code hosting, Actions CI, container registry (GHCR) | [Phase 0](02-phase-0-repository-and-monorepo-setup.md), [Phase 12](17-phase-12-containers-ci-releases-and-unraid.md) |
| HoYoLAB (your game account, linked to ZZZ) | Roster import, check-in, Battle Chronicle | [Phase 4](06-phase-4-hoyolab-sidecar.md) |
| Discord server where you can create a webhook | Alerts | [Phase 7](09-phase-7-notifications-and-the-weekly-digest.md) |
| SMTP mailbox (Gmail app password, Fastmail, or your own) | Email alerts | [Phase 7](09-phase-7-notifications-and-the-weekly-digest.md) |
| Anthropic API key (optional; or a local Ollama model) | AI assist | [Phase 9](11-phase-9-ai-assist.md) |

On HoYoLAB, open Battle Chronicle once and make sure your ZZZ account appears there; the sidecar reads the same data.

## Tools

| Tool | Why | Install (macOS / Linux) | Install (Windows) | Check |
| --- | --- | --- | --- | --- |
| Git | Version control | `brew install git` / `sudo apt install git` | `winget install Git.Git` | `git --version` |
| Bun 1.4+ | Runtime, package manager, test runner for all TypeScript | `curl -fsSL https://bun.sh/install \| bash` | `powershell -c "irm bun.sh/install.ps1 \| iex"` | `bun --version` |
| Node 22 LTS | A few tools (svelte-check, Playwright) still expect Node | `brew install node@22` / via nvm | `winget install OpenJS.NodeJS.LTS` | `node -v` |
| uv | Python versions, venvs and packages for the sidecar | `curl -LsSf https://astral.sh/uv/install.sh \| sh` | `powershell -c "irm https://astral.sh/uv/install.ps1 \| iex"` | `uv --version` |
| Docker (Desktop or Engine + Compose v2) | Local runs and the production images | Docker Desktop / `sudo apt install docker.io docker-compose-v2` | Docker Desktop with WSL 2 | `docker compose version` |
| Tesseract 5 | OCR of event reward images | `brew install tesseract` / `sudo apt install tesseract-ocr` | `winget install UB-Mannheim.TesseractOCR` | `tesseract --version` |

Then install Python through uv (no system Python needed):

```bash
uv python install 3.12
```

## Editor setup (VS Code)

Install these extensions: **Svelte for VS Code**, **Tailwind CSS IntelliSense**, **Biome**, **Python** + **Ruff**, **SQLite Viewer**, **Docker**. In settings, set Biome as the default formatter for TypeScript, JavaScript, JSON and Svelte, and turn on format-on-save.

## Git identity

```bash
git config --global user.name "Nicolas"
git config --global user.email "you@example.com"
git config --global init.defaultBranch main
# Windows only: keep LF line endings in the repo
git config --global core.autocrlf input
```

## Done when

- [ ] Every command in the **Check** column prints a version.
- [ ] `uv python list` shows a 3.12 interpreter.
- [ ] `docker run --rm hello-world` prints its greeting.
- [ ] Your ZZZ account shows in HoYoLAB's Battle Chronicle.

---

[← Overview](00-overview.md) · [Contents](README.md) · [Phase 0 — Repository and monorepo setup →](02-phase-0-repository-and-monorepo-setup.md)
