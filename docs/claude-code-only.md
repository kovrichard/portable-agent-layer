# Claude Code only

What PAL ships to Claude Code and not yet to the other agents (opencode, Cursor,
Copilot, Codex, Antigravity). A spec that scopes work to Claude Code adds its row
here in the same PR; the PR that ports it removes the row. Per-event hook coverage
lives in `event-log-coverage.md` and is not repeated here.

## Features

| Feature | Where | Why Claude Code only | Since |
| ------- | ----- | -------------------- | ----- |
| Dark factory | `assets/plugins/dark-factory/` | A Claude Code plugin: roles are Claude Code subagents, `build.mjs` maps tiers to Claude model ids and launches `claude`. Breaks principle 3 (tiers through `pal cli`). | 2026-10 |
| Compaction warning (ISC-100) | `compaction_near` event, `pal cli compaction backtest` | Reads Claude Code transcript usage and Claude Code's own compaction rules (window, summary buffer, idle compaction). The threshold warning is live: a predicted prompt gets one line of prompt context. The idle trigger is shadow. | 2026-11-08 |
| Repo state after git commands (ISC-120) | `src/hooks/PostGitInfo.ts`, `git_state_injected` event | Replies with Claude Code's PostToolUse `additionalContext` shape; wired only in `settings.claude.json`. | 2026-11-12 |
| Last exchange restored after compaction | `src/hooks/CompactRecover.ts` | Wired only in `settings.claude.json` (SessionStart `compact`). Kept under Claude Code's 10,000 characters per hook (`hookTextLimit`): the oldest log entries of an active run go first, then the exchange is shortened. | — |
| Advisor | `pal cli advise`, `src/inference/advisor-model.ts` | Reads the running session's transcript mid-turn, and only Claude Code's transcript reader exists. The `advisor` setting takes all six agents; the other five do nothing yet. | 2026-12-19 |
| Subagents in an unattended run | `pal cli unattended start --subagents`, `src/safety/run-subagents.ts`, `src/hooks/SubagentStop.ts` | Needs a launch that asks for its own worktree (`isolation`), and the `background_tasks` list in Claude Code's Stop and SubagentStop. Elsewhere a launch is refused and a stop is sent back as before. | 2027-01-01 |

## Hooks wired per agent

From the hook configs PAL installs (`assets/templates/settings.claude.json`,
`assets/templates/hooks.*.json`). opencode runs its hooks in-process
(`src/targets/opencode/plugin.ts`) and is not listed.

| Hook | Claude Code | Cursor | Copilot | Codex | Antigravity |
| ---- | ----------- | ------ | ------- | ----- | ----------- |
| `CompactRecover` | ✅ | — | — | — | — |
| `AttentionEvent` | ✅ | — | — | — | — |
| `PostGitInfo` | ✅ | — | — | — | — |
| `SubagentStop` | ✅ | — | — | — | — |
| `RtkWrap` | ✅ | ✅ | ✅ | — | — |
| `SkillGuard` | ✅ | ✅ | ✅ | — | — |
| `LoadContext` | ✅ | ✅ | ✅ | ✅ | — |
| `UserPromptOrchestrator` | ✅ | ✅ | ✅ | ✅ | — |
| `PreCompactPersist` | ✅ | ✅ | ✅ | ✅ | — |
| `SessionClose` | ✅ | ✅ | ✅ | ✅ | — |

A dash means PAL does not wire the hook for that agent; whether the agent has an
equivalent event is recorded in `event-log-coverage.md`.
