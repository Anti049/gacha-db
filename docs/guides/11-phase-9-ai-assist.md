[← Phase 8 — App sign-in, profiles, security and admin data entry](10-phase-8-app-sign-in-profiles-security.md) · [Contents](README.md) · [Phase 9B — Controlling the daily-automation VM (gacha-dailies) →](12-phase-9b-controlling-the-daily-automation-vm.md)

# Phase 9 — AI assist

**On this page:** [9.1 What AI may and may not do](#91-what-ai-may-and-may-not-do) · [9.2 Provider abstraction — `packages/ai`](#92-provider-abstraction--packagesai) · [9.3 Rule and AA extraction](#93-rule-and-aa-extraction) · [9.4 Review queue](#94-review-queue) · [9.5 Team summaries](#95-team-summaries) · [9.6 Ask your roster](#96-ask-your-roster) · [9.7 Patch impact](#97-patch-impact) · [9.8 Tests](#98-tests) · [Done when](#done-when)

Phase 9 adds AI where reading and explaining help, and keeps it away from the numbers. The model proposes synergy rules and Additional Ability conditions for you to approve, writes short summaries, answers questions about your roster by calling the [Phase 5](07-phase-5-the-engine.md) engine as tools, and summarises what a patch changes for you. Scores, odds and plans stay deterministic.

## 9.1 What AI may and may not do

| AI does | AI never does |
| --- | --- |
| Propose pair rules and AA conditions from kit text, with the quoted sentence | Change a score, weight or rule without your approval |
| Summarise a team's score breakdown in plain words | Invent numbers: every figure in an answer comes from a tool result |
| Answer questions by calling engine functions | Call HoYoLAB or write to accounts |
| Summarise patch notes against your roster | Run when the provider is set to Off |

## 9.2 Provider abstraction — `packages/ai`

Create a new package `@gp/ai` (depends on `@gp/core`, `@gp/engine`):

```ts
// One interface over Claude and Ollama, so the rest of the app never imports a vendor SDK.
export interface ChatTool { name: string; description: string; input: object /* JSON Schema */; run(args: unknown): Promise<unknown>; }
export interface AiProvider {
	chat(opts: { system: string; messages: { role: 'user' | 'assistant'; content: string }[]; tools?: ChatTool[]; maxTokens?: number }): Promise<string>;
}
```

- **Claude:** `bun add @anthropic-ai/sdk`. Use the Messages API with `tools`; loop while the reply's `stop_reason` is `tool_use`: run each tool, send back `tool_result` blocks, stop after 8 rounds. Default to a small, fast model for extraction and summaries and let Settings pick a larger one for “Ask your roster”. Read model names from Settings rather than hard-coding them, and check current model ids in the Anthropic docs when you build this.
- **Ollama:** POST `${OLLAMA_URL}/api/chat` with `tools` (same JSON Schema shape) and a tool-capable local model; same loop.
- **Off:** a provider whose `chat` throws `AiDisabled`; every caller handles it by hiding the AI panel.

Add the provider choice (Claude / Ollama / Off), model names and a monthly token budget to the Settings Automation card; the provider counts usage from each response and refuses calls past the budget.

## 9.3 Rule and AA extraction

Add the `rules` job to `jobs.ts` (runs after `character.new`, and on demand). For each new or changed kit:

1. Send the kit text plus the names and kits of agents it mentions, with a system prompt that asks for JSON only: `{ aaCondition, tags: [...], pairs: [{ with, points, why, quote }] }`.
2. Validate the JSON with a schema (`bun add zod`); discard anything that fails, or whose `quote` is not an exact substring of the kit text.
3. Clamp `points` to ±20 and save as `rules` rows with `status: 'proposed'`, `origin: 'ai'`, plus `quote`. AA conditions go to the same review list as the [Phase 5](07-phase-5-the-engine.md) unparsed ones.
4. Emit `rule.proposed`, and add it to the [Phase 7](09-phase-7-notifications-and-the-weekly-digest.md) alert table as an optional alert (off by default).

Add the `ai.queue` subscriber to the event loop to schedule this job when `character.new` or a kit change arrives.

## 9.4 Review queue

On the Team Builder page ([Phase 6](08-phase-6-web-app.md)), add a **Rule review** panel: each proposal shows the pair, points, reason, the quoted kit sentence and its source link, with Approve, Edit and Reject. Approving sets `status: 'approved'` and triggers the engine refresh, so scores change only after a person agrees. An Undo link reverts the last decision. The pending count shows on the rail icon.

## 9.5 Team summaries

For each saved team and the top 10 teams, send the `ScoreBreakdown` parts (already computed) and ask for two sentences on why it works and one on its weak point. Cache by a hash of the parts, so the summary regenerates only when the score changes. Show it in the Team Builder's AI summary panel with a small “AI” label.

## 9.6 Ask your roster

A chat box on the Team Builder and Pulls pages. The model gets read-only tools that wrap existing engine and query functions:

| Tool | Wraps |
| --- | --- |
| `list_roster` | owned agents with rank, level, W-Engine |
| `best_teams(pool, minScore, includes?)` | `allTeams` ([5.5](07-phase-5-the-engine.md#55-every-synergistic-team)) |
| `score_team(ids)` | `scoreTeam` ([5.3](07-phase-5-the-engine.md#53-team-score)) |
| `endgame_picks(mode)` | `bestDisjoint` ([5.6](07-phase-5-the-engine.md#56-teams-for-an-endgame-mode)) |
| `pull_priority()` | `marginalValue` ranking ([5.7](07-phase-5-the-engine.md#57-pull-priority-and-free-s-rank-pick)) |
| `odds(pulls, withWeapon)` | `featuredOdds` ([5.8](07-phase-5-the-engine.md#58-pull-odds)) |
| `upcoming_banners()` | `banners` query |

The system prompt says: answer only from tool results, name the tool each number came from, and say “I can't tell from the data” otherwise. The UI shows which tools were called under each answer.

## 9.7 Patch impact

On `version.update`, send the patch notice text plus your roster and wishlist and ask for a short list: new agents and how they fit your teams (using `marginalValue` via the tool), reruns of wanted agents, and changes to agents you own. Show it on the Meta & Patch page and add it as a section of the [Phase 7](09-phase-7-notifications-and-the-weekly-digest.md) weekly digest.

## 9.8 Tests

Test the parsing and validation with recorded model replies (fixtures), not live calls. One test feeds a reply whose `quote` is not in the kit text and checks it is discarded; another checks that the Off provider hides every AI panel.

## Done when

- [ ] With the Claude or Ollama provider set, a new agent's kit produces proposed rules with quotes in the review panel.
- [ ] Approving a proposal changes the affected teams' scores; rejecting changes nothing.
- [ ] “Which of my teams is best for Deadly Assault?” answers with numbers that match the Endgame page and lists the tools it used.
- [ ] Setting the provider to Off removes every AI panel and the app works as before.

---

[← Phase 8 — App sign-in, profiles, security and admin data entry](10-phase-8-app-sign-in-profiles-security.md) · [Contents](README.md) · [Phase 9B — Controlling the daily-automation VM (gacha-dailies) →](12-phase-9b-controlling-the-daily-automation-vm.md)
