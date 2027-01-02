# PAL System Architecture

<!--
SYSTEM ARCHITECTURE TEMPLATE
=============================
This file defines the GENERIC architecture patterns for any PAL installation.
These are the foundational patterns that apply to ALL PAL implementations.

WHAT GOES HERE:
- The Founding Principles (universal)
- Generic system patterns (skill structure, hook lifecycle, memory layout)
- Architecture diagrams showing how components interact
- Design philosophy and constraints

WHAT DOES NOT GO HERE:
- User-specific skill counts, configurations, or API keys
- Personal projects or deployment details
- Ephemeral state or session-specific information
-->

**The Founding Principles and Universal Architecture Patterns for the Portable Agent Layer**

---

## Core Philosophy

**PAL is scaffolding for AI, not a replacement for human intelligence.**

AI systems need structure to be reliable. Like physical scaffolding supports construction work, PAL provides the architectural framework that makes AI assistance dependable, maintainable, and effective — regardless of which AI agent runs underneath.

---

## The Founding Principles

### 1. Portability First

**PAL exists so your AI context, memory, and workflows survive any single tool.**

AI agents come and go. Your accumulated knowledge, preferences, and workflows should not be locked into one vendor's tool. PAL abstracts the agent-specific layer so the same skills, hooks, memory, and configuration work across Claude Code, opencode, and future agents.

**What portability means in practice:**
- No agent-specific assumptions in core logic
- Agent-specific code isolated in `src/targets/`
- Skills, memory, and TELOS (Greek: τέλος — end/purpose/goal; the user's persistent life context) are agent-agnostic
- A single `pal cli install --<agent>` registers everything

### 2. Cross-Platform by Default

**Every feature must work identically on macOS, Linux, and Windows.**

No platform-specific code without a portable fallback. Path resolution, shell commands, and file operations use cross-platform abstractions. Environment overrides (`PAL_HOME`, `PAL_PKG`, etc.) let users customize paths without touching code.

### 3. The Continuously Upgrading Algorithm

**The Algorithm is the gravitational center — everything else exists to serve it.**

PAL is built around a universal pattern for accomplishing any task: **Current State → Ideal State** via verifiable criteria. This pattern applies at every scale. The Algorithm states it as the conditions of finished work and leaves the steps to the agent.

Everything feeds back into improving The Algorithm:
- The **Memory System** captures signals from every interaction
- The **Hook System** labels how the user received each reply and measures their turns
- The **Adaptation System** turns the user's corrections into rules and standing opinions

### 4. Scaffolding > Model

**The system architecture matters more than the underlying AI model.**

A well-structured system with good scaffolding will outperform a more powerful model with poor structure. PAL's value comes from:
- Organized workflows that guide AI execution
- Routing systems that activate the right context
- Quality gates that verify outputs
- Memory systems that enable learning
- Feedback systems that provide awareness

### 5. As Deterministic as Possible

**Favor predictable, repeatable outcomes over flexibility.**

- Same input → Same output
- Behavior defined by code and hooks, not prompt variations
- Version control tracks explicit changes
- Hooks run deterministic TypeScript, not prompt-driven logic

### 6. Code Before Prompts

**Write code to solve problems, use prompts to orchestrate code.**

Prompts should never replicate functionality that code can provide:
- Hooks are TypeScript, not prompt instructions
- Tools are CLI programs, not natural language procedures
- Memory is structured JSON/JSONL, not freeform text
- Configuration is `~/.pal/settings.json`, not prose in CLAUDE.md

### 7. Clear Thinking + Prompting is King

**The quality of outcomes depends on the quality of thinking and prompts.**

Before any code, before any architecture — there must be clear thinking:
- Understand the problem deeply before solving it
- Define success criteria before building
- Challenge assumptions before accepting them
- Simplify before optimizing

### 8. UNIX Philosophy

**Do one thing well. Compose tools through standard interfaces.**

- Each hook handler does one thing
- Each tool is a standalone CLI program
- Each skill is a self-contained capability
- Hooks compose via `Promise.allSettled` — independent, parallel, isolated failures
- Tools compose via `pal cli <name>` — standard I/O, exit codes

### 9. CLI as Interface

**Every operation should be accessible via command line.**

- `pal cli <command>` for system management and user-facing utilities
- Skills triggered via agent slash commands
- No hidden operations — everything is scriptable and testable

### 10. Spec / Test First

**Define expected behavior before writing implementation.**

- Write tests before implementation
- Tests should fail initially
- Implement until tests pass
- Run `check-write`, `type-check`, and `test` after every edit

### 11. Custom Skill Management

**Skills are the organizational unit for all domain expertise.**

Skills are active orchestrators, not passive documentation:
- **Self-activating:** Trigger automatically based on user request
- **Self-contained:** Package all context, workflows, and tools
- **Composable:** Can invoke other skills and agents
- **Evolvable:** Easy to add, modify, or deprecate

### 12. Custom Memory System

**Automatic capture and preservation of valuable work.**

Every session, every insight, every decision — captured automatically:
- Where each session stopped, kept in the progress tree
- Reactions to each reply labelled: corrected, praised, approved, …
- Corrections counted, and a rule drafted for the user to approve when one kind keeps coming back

### 13. Permission to Fail

**Explicit permission to say "I don't know" prevents hallucinations.**

The AI has explicit permission to say "I don't know" when:
- Information isn't available in context
- Multiple conflicting answers seem equally valid
- Verification isn't possible

Fabricating an answer is far worse than admitting uncertainty.

---

## Skill System Architecture

### Canonical Skill Structure

```
assets/skills/<name>/
├── SKILL.md              # Main skill file (REQUIRED)
└── tools/                # CLI tools for automation (optional)
    └── tool-name.ts      # TypeScript CLI tool
```

### SKILL.md Format

```markdown
---
name: skill-name
description: What it does. Use when [triggers]. Capabilities.
---

# Skill Name

Brief description.

## Workflow
[Steps, decision trees, or procedures]
```

### Key Rules

- **Description**: Used by the agent for skill matching — be specific about triggers
- **One SKILL.md per skill**: The single entry point
- **Tools are optional**: Only add when the skill needs CLI automation
- **Skills are agent-agnostic**: No agent-specific assumptions in SKILL.md

### Checks After Use

When the work a skill was loaded for is over, PAL counts in the background what went wrong and now and then asks a model whether the skill could be followed, whether it helped and what to change in it. This runs in shadow: no skill is edited, and the feedback row only asks the user whether a suggestion is right. `pal cli skill checks [name]` lists the suggestions, newest first; `pal cli skill label <check> <right|wrong>` records whether one was right. `dynamicContext.skillChecks: false` in `~/.pal/settings.json` switches it off, and `skillChecks.perDay` (default 3) limits the model calls.

### Feedback Row

PAL asks about what it suggests: a fix for a skill, a rule drafted from the user's corrections. `src/context/feedback-questions.ts` reads the open questions from the stores their answers go to. In Claude Code the `pal-status` mod (`assets/plugins/pal-status`) shows one in a row above the prompt: 1 yes, 2 no, 3 later, 0 undo. It is never there while work runs, beside Claude Code's own survey, or while the agent's last reply asks something and has lines that start with 0 to 3, where a digit is meant for the agent. A click is saved after 10 seconds or with the next message, so undo has nothing to take back. Text that does not fit opens in a panel, only on a click; `/pal-questions` opens the same panel with every open question.

- **How often:** at most one new question a day. Each ignored one doubles the days until the next, up to 8; each yes or no halves them (`src/context/feedback-asking.ts`).
- **Ignored** is never a no. It means the user sent 10 messages past a visible question; after ten yes or no clicks the number is learned from them, between 3 and 15. The question comes back once on another day, then stays in the list only.
- **Every agent:** `pal cli feedback` lists the questions and `pal cli feedback answer <id> yes|no|later` answers one. Where the row was used in the last 30 days, the agent leaves the rule the row would show to it. Every other rule draft stays the agent's to bring up, and so does that one after two days of work without a trace of it in the row.
- **Recorded:** `feedback_seen` and `feedback_answer` events, which hold ids and counts and go only where `pal cli sync` takes the user's own events. `pal cli feedback report` counts the row's questions per type and PAL version, and says whether at least 1 in 5 were answered after 30 shown; if not, the row should go.
- **Off:** `dynamicContext.feedbackRow: false`.
- **Testing the mod:** `claude plugin test assets/plugins/pal-status`; CI has no Claude Code, so run it after changing the mod.

---

## Hook System Architecture

### Lifecycle

```
┌─────────────────────┐
│   Session Start     │──► LoadContext.ts
│                     │    - Regenerate CLAUDE.md if stale
│                     │    - Inject dynamic context (system-reminder)
└─────────────────────┘

┌─────────────────────┐
│  User Prompt Submit │──► UserPromptOrchestrator.ts
│                     │    - Prompt context (one merged system-reminder):
│                     │      contextual steering, skill trigger matches,
│                     │      approved rules, entity cards
│                     │    - Reaction label (detached)
│                     │    - Session naming (first prompt)
└─────────────────────┘

┌─────────────────────┐
│   Pre Tool Use      │──► SecurityValidator.ts
│                     │    - Bash command validation
│                     │    - File path validation
│                     │──► SkillGuard.ts
│                     │    - Block false-positive skill matches
└─────────────────────┘

┌─────────────────────┐
│       Stop          │──► StopOrchestrator.ts → runStopHandlers()
│                     │    Detached (inference-bearing, fire-and-forget):
│                     │    - Entity extraction, agenda, skill check
│                     │    Concurrent (Promise.allSettled):
│                     │    - Work session capture
│                     │    - Session note (stopped-at copied from the closing line)
│                     │    - Project touch / history
│                     │    - Persist last exchange (compaction recall)
│                     │    - Cache last response (for the next reaction label)
│                     │    - Desktop notify
│                     │    - Write context digests (semi-static sources)
│                     │    - Auto-backup
│                     │    - Count updates
│                     │    - Tab reset
└─────────────────────┘
```

### Per-Agent Turn Contract

Every agent's turns are measured and its replies filed under the session id the agent sent. What differs is whether the prompt hook can hand context back, and where the final reply comes from.

| Agent | Prompt event → context per turn | Final reply from |
|-------|---------------------------------|------------------|
| Claude Code | `UserPromptSubmit` → plain text | `Stop` transcript |
| Codex | `UserPromptSubmit` → `hookSpecificOutput.additionalContext` | `Stop` `last_assistant_message` |
| VS Code | `UserPromptSubmit` → `hookSpecificOutput.additionalContext` | `Stop` transcript |
| opencode | `chat.message` → synthetic part | `session.idle` session messages |
| Cursor | `beforeSubmitPrompt` → `additional_context`, undocumented | `afterAgentResponse` `text` (`AgentResponse.ts`) |
| Copilot CLI | `userPromptTransformed` → `modifiedTransformedPrompt` (`PromptTransformed.ts`) | `agentStop` transcript |

The Copilot CLI drops what its `userPromptSubmitted` hook returns, so that hook only measures the turn and parks the context; `userPromptTransformed` fires next and appends it to the prompt the model receives. It also writes the reply to the `agentStop` transcript only after that hook returns, so a stop whose transcript still ends on the user's message hands off to a detached `StopDeferred.ts`, which waits for the reply before running the stop handlers. Cursor documents no context field on `beforeSubmitPrompt`, so PAL offers `additional_context` there without knowing whether it reaches the model; its documented context channel is session start. cursor-agent also runs every hook in `~/.claude/settings.json`, so when PAL's own Cursor hooks are installed, the copy registered with `--agent=claude` exits at once (`lib/cursor-shadow.ts`) and each Cursor event runs PAL once. `test/agent-turns.test.ts` and `test/agent-turns.spawn.test.ts` hold each agent to this table.

### Design Principles

- **Fail-open**: Hook errors never block the user's session
- **Detached inference**: Long inference calls (entity extraction, agenda, skill check) spawn detached child processes that survive the hook returning. The parent hook exits in milliseconds — cold-start latency for the subscription CLI no longer blocks the next prompt.
- **Parallel execution**: Non-inference handlers run via `Promise.allSettled` — one failure doesn't block others
- **Idempotent**: Handlers check for existing state before writing (the session note is not recorded again in the same words, and a session gets one line of project history a day)
- **Timeout-aware**: Inference calls have hard timeouts (60s default; longer because they run detached and don't block the user)
- **Race-safe**: Detached claim files use atomic `rename()` with ENOENT treated as a benign "already claimed" signal (opencode fires `session.idle` + `session.diff` concurrently)
- **Subagent-aware**: `LoadContext.ts` skips heavy context loading for subagent sessions

### Configuration

Hooks are registered in the agent's settings file during `pal cli install`. Each agent's hook docs, settings docs and deny shape are listed in `~/.pal/docs/AGENT_HOOKS.md`.

```json
{
  "hooks": {
    "SessionStart": [{ "type": "command", "command": "bun run <path>/LoadContext.ts" }],
    "UserPromptSubmit": [{ "type": "command", "command": "bun run <path>/UserPromptOrchestrator.ts" }],
    "PreToolUse": [
      { "type": "command", "command": "bun run <path>/SecurityValidator.ts", "matcher": "Bash" },
      { "type": "command", "command": "bun run <path>/SkillGuard.ts", "matcher": "Skill" }
    ],
    "Stop": [{ "type": "command", "command": "bun run <path>/StopOrchestrator.ts" }]
  }
}
```

---

## Memory System Architecture

### Data Folders

The user's data sits in four folders under `~/.pal/`. Each holds one kind of data:

| Folder | Holds | Export | Backup before a layout move |
|---|---|---|---|
| `memory/` | What PAL learned and recalls: knowledge, opinions, wisdom, adaptation rules, who the user is and their machines | yes | yes |
| `records/` | What happened, one folder per store: copied agent transcripts (`raw/claude/`), the bronze event log (`bronze/`), the ledger, claim checks, the sessions archive | yes, except `records/raw/` and the event text and tool output in `records/bronze/` | yes |
| `work/` | The user's work, one folder per store: projects with their session history (`projects/`), history from unregistered folders (`unbound-history/`), the progress tree, task ISAs (`tasks/`), scheduled prompts (`schedules/`) | yes | yes |
| `state/` | This machine's working state that is not cache: sessions and session names, the hooks' per-session files, collector cursors, the transcript-copy list, scheduled-prompt marks, the day stale items were last closed and whether closing was announced. An install keeps it in `memory/state/` until the owner runs the move. Never synced | no | yes |

Beside them, `settings.json` is the user's configuration, `cache/` holds what is rebuilt on the next read, and `backups/` holds the archives and manifests that migrations write.

A store moves between folders only through an owner-run migration (`pal cli migrate <id>`), and reads its former folder until that runs. Every store PAL records to, with its group and folder, is listed in `src/bronze/bronze.ts`.

What `pal cli helpers` records about subagents is part of the progress tree, not a store of its own: each one is a `helper_run` event in bronze that names the item it helped with.

### Directory Structure

```
memory/
├── adaptation/                    # Rules drafted from corrections, and approved opinions
│
├── relationship/
│   └── opinions-context.md        # Approved opinions, rendered for native loading
│
└── learning/failures/             # Low-rating captures from older versions, no longer written or read

records/                           # What happened, one folder per store
├── ratings/ratings.jsonl          # 1 to 10 ratings from older versions, no longer written or read
└── ...                            # ledger, claim checks, labelled turns, rule events, reflections, ...

work/                              # The user's work, one folder per store
├── projects/<slug>/               # Per-project ISA.md and session history
├── progress-tree/events.jsonl     # The progress tree's event log
└── ...                            # unbound history, task ISAs, schedules
```

### Data Flow

```
Session interaction
  │
  ├─► [SessionStart, the day's first] Items nobody returns to ──► closed as stale in work/progress-tree/events.jsonl
  │
  ├─► [Stop] Session note (no model) ──► progress-tree stopped-at, projects/<slug>/ history
  │
  └─► [Prompt] Reaction labels ──► records/labelled-turns/, corrections counted per kind of mistake
```

### Items Closed as Stale

The progress tree (`pal cli progress`) closes an item by itself when nobody returns to it. Closed as stale is a state of its own, not finished: it leaves the lists and the session text, nothing that counts finished work counts it, and its tickets stay as they are.

- **When.** After a number of days on which the item's project was worked on and nobody touched the item or anything under it. Calendar days do not count, so a project at rest closes nothing. A day is the user's own, in the timezone of PAL's settings, and UTC without one.
- **The limit is learned.** Over all projects, each time an unfinished item was left alone is one case. After `d` such days the chance of a return is (cases of `d` or more days that ended with a return + 1) / (cases of `d` or more days + 2), and the limit is the first `d` from 5 to 60 where it is below 5%. Without history it is 60.
- **What counts as a return.** Someone's work: open, enter, park, wait, done, a hand-written stopped, decide, attach (commits PAL attached included), follow-up. What PAL writes by itself does not count and makes no worked day: where git stood, how a PR ended, the note at a session's end, a closing.
- **Never closed.** What waits on the user, what a session is on (the one starting, or one that wrote in the last two hours), what has a pull request PAL has not recorded as merged or closed, what has a follow-up due today or later, and what has an open item under it.
- **Coming back.** Entering a closed item, recording on it, or opening something under it brings it back with all its notes, and counts as a return in the limit. The note at a resumed session's end brings it back too, but does not count as a return.
- **Taking a pass back.** `pal cli progress stale --undo` opens everything the newest pass closed in this project, or with `--all` in every project, as it was. The undo names the pass and its items, so it holds whatever the clocks of two machines say, and when both had closed the same item. It is not a return, so the limit stays, and the items stay open until someone works on them and leaves them alone again. Running it again takes back the pass before.

It runs at the first session start of the day, over every project. Each project's closings are one line of its log and one `work_stale` event in bronze. The next session of a project says how many were closed; `pal cli progress stale` shows the limit, the numbers behind it and the closed items, and `--preview` what the next pass would close.

**The first pass only announces.** Where no pass has ever closed anything, the first one that would close something closes nothing: that session tells the user how many items it would be, how to see them and how to stop it. Nothing closes before a whole day the user worked on, in their own timezone, and at least 24 hours have passed since. `pal cli settings set dynamicContext.closeStaleItems false` turns closing off.

**Why there was no shadow phase.** A new rule normally runs in shadow mode first, with its verdicts recorded and nothing acting on them. This one went live without that: it was backtested on months of real history, with the limit learned from the data before a date and its closings checked against what was returned to after it, and its first pass only announces. Every closing can be taken back.

### Opinion Lifecycle

```
A rule the user states            A kind of mistake the user keeps correcting
  │                                 │
  └─► pal cli rule add-opinion      └─► rule draft ──► pal cli rule approve <id>
                │                                 │
                └────► opinion, rules.jsonl ◄─────┘
                                  │
                                  ├─► everywhere: relationship/opinions-context.md, loaded natively every session
                                  └─► one project: the session-start reminder, in that project's sessions only
```

A correction costs no drafting call. Code counts the confirmed corrections of each kind since PAL last looked at it (`src/opinions/draft-due.ts`). When a kind reaches its number, 20 at first, and no draft waits for an answer, one call on the medium tier reads its newest 20 corrections next to the user's rules, and drafts one rule or says why there is none: most of them correct no mistake, a rule covers them already, or they share nothing one instruction could prevent. Either way the count starts again. A no to a draft doubles the number of its kind, up to 160, and a yes halves it, down to 10. The draft applies in one project when every correction it cites comes from there, otherwise everywhere. Every look is a `rule_draft` event, every answer a `rule_decision` event, and the number is derived from the two. Drafts from before this (`set-aside`) wait for nothing.

The model is told which rules are in force, refused or retired. A refused rule closes its topic; a retired one bars only the same rule, so a clearly different one may be drafted. Code has the last word on repeats: a draft in the exact words of a rule the user refused, retired or already has where the draft would apply is dropped (`already-answered`). Approving a draft whose words an opinion already has closes the draft and adds no double.

A waiting draft is in `pal cli rule list` and the control room, and the agent tells the user about it (`src/context/draft-reminders.ts`): in the next session, then after 1, 2 and 4 more days of work. It lapses after 8 days of work without an answer, so one that nobody answers holds the others back for about 15 such days. Three things keep this honest:

- **Only a reply somebody reads counts as shown** (`rule_draft_shown`). A headless Claude Code session (`claude -p`, or an SDK app that names no channel) and an unattended run neither get the reminder nor use it up. The other agents do not say that they run headless, so their replies count.
- **Days are days the user worked**: those with a message or a session start outside headless sessions. A holiday uses up none.
- **A lapse is no answer.** It is a `rule_decision` event with the decision `lapsed`. The draft stays on record and can still be approved or denied; the number of its kind stays as it is, and its corrections are counted again from the lapse.

This went live without shadow mode, which departs from PAL's principle that a new prompt first runs without effect until it passes a backtest (principle 4 in the repository's `AGENTS.md`). The reason: a draft steers nothing until the user says yes, so the worst a bad one does is ask a needless question. Before it shipped, the prompt passed its eval (`eval/rule-drafter`) and was replayed once over real corrections. What neither shows is how often a user says yes; the `rule_decision` events will.

An opinion applies everywhere unless it is saved with `--project`; `pal cli rule scope <id>` moves it. It names its project by slug and never by path, so it follows the project to another machine and through a rename. There is no limit on how many opinions there are or how long they are: `pal cli rule list` and `add-opinion` show what they add to a session, and warn when that is more than everything else PAL loads at session start.

---

## Context Loading Architecture

### Three-Tier Design

**Tier 1 — Operational** (loaded natively at agent startup):
- CLAUDE.md / AGENTS.md — identity, closing line, conditions of finished work, context routing table
- Loaded once per session, always available, never re-fetched

**Tier 2 — Semi-static** (pre-compiled at previous session stop and after every decision on a rule, loaded natively):
- Opinions that apply everywhere, steering rules
- Written to disk by `writeContextDigests()` at Stop time
- Loaded natively per-agent: `@imports` in CLAUDE.md (Claude Code), `instructions[]` in opencode config, `.mdc` rules in `~/.cursor/rules/` (Cursor), `.instructions.md` in `~/.copilot/instructions/` (Copilot), always-on rules in `~/.gemini/config/plugins/pal/rules/` (Antigravity)
- Content is global/user-level — safe to pre-compile (not project-scoped)

**Tier 3 — Dynamic** (injected fresh each session by LoadContext hook):
- Scope rules of the project's mode, the project's own opinions, progress tree, active projects
- Changes per-session or is project-scoped — can't be pre-compiled
- Injected as `<system-reminder>` block via stdout
- Each section independently toggleable in `~/.pal/settings.json → dynamicContext`, except the scope rules, which `mode` chooses

### Semi-Static Registry

All semi-static sources are defined in `src/context/semi-static.ts` via `getSemiStaticSources()`. Adding one entry there propagates automatically to every consumer — no other files need to change.

### Dynamic Injection Order

```
LoadContext.ts
  │
  ├─► Regenerate CLAUDE.md if template/telos changed
  │
  └─► Build system-reminder (dynamic sections only):
      1. Scope rules of the project's mode (first, so a cut-off reminder still has them)
      2. Opinions of this project only (every agent; see below for a compaction)
      3. loadAtStartup files (user-configured)
      4. Progress tree
      5. Due nudges (a waiting rule draft; Cursor only)
      6. Opinions that apply everywhere (Codex only; other agents load them natively)
      7. Active projects
      8. Steering rules (Codex only)
```

After a compaction only Claude Code and Codex run the session-start hook again, and get a shorter reminder: the scope rules, this project's opinions and where the work stands. opencode builds the full reminder anew for every message, so it never loses it. Cursor, Copilot and Antigravity keep what the compaction summary kept.

For Copilot the reminder is also written to `~/.copilot/instructions/pal-session.instructions.md`, without this project's opinions, because Copilot loads that file in every folder.

### Injection Budget

Claude Code caps each string a hook injects at **10,000 characters**: plain stdout as a whole, or each JSON field (`additionalContext`, `systemMessage`) on its own. Over the cap, the text is saved to a file and replaced with the file path plus a preview of the first 2,000 characters, and the model is never told to read the file. No setting raises the cap.

Design rules for anything injected by a hook (Tier 3 and per-prompt reminders):
- Stay under 10,000 characters per hook output.
- Put what matters most in the first 2,000 characters, in case a future change crosses the cap.
- Measure before adding a section: pipe a SessionStart payload into `LoadContext.ts` and count the bytes.
- A project's opinions have no limit of their own, so `pal cli rule add-opinion`, `pal cli rule list` and `pal cli doctor` warn when they push the reminder over the cap (`CLAUDE_HOOK_TEXT_LIMIT` in `src/core/agent.ts`).

Tier 1 and Tier 2 load as memory files, not hook output, so this cap does not apply to them.

Codex [shortens a hook's `additionalContext`](https://learn.chatgpt.com/docs/hooks) above about 2,500 tokens (four bytes each), and its reminder also carries the everywhere opinions and the steering rules. So PAL's session-start hook sets `additionalContextLimit` to 20,000 tokens in `hooks.codex.json` (2027-01-02: thirty opinions already passed the default). Codex asks the user to trust a hook again whenever its entry changes, and skips it until then, so change that number rarely.

Other agents' limits are not documented here; check them before relying on the same budget.

### On-Demand Context

Everything else loads via the routing table in CLAUDE.md. The AI reads files only when the current task requires that context — no upfront loading of the full system.

---

## Inference Routing Architecture

### Subscription-First Model

PAL's background inference (session naming, correction checks, entity extraction, etc.) routes through whichever subscription CLI is currently hosting the session. No API key is required by default — the user already pays for the subscription that comes with their agent.

### Routing Table

The active agent is detected via `getActiveAgent()` in `src/core/agent.ts` (driven by the `PAL_AGENT` env var set per-target). The dispatcher in `src/inference/inference.ts` then routes to the matching CLI:

| Active agent | CLI invoked | Notes |
|--------------|-------------|-------|
| `claude` | `claude --print` | Inherits the user's Claude Code subscription |
| `opencode` | `opencode run` | Output parsed via `extractOpencodeText()` |
| `cursor` | `cursor-agent` | argv-only, no stdin |
| `copilot` | `copilot` | GitHub Copilot CLI |
| `codex` | `codex exec` | Falls back to `PAL_OPENAI_API_KEY` if the `codex` binary is missing |
| `antigravity` | `agy --input-format stream-json` | Runs in an empty temp workspace under a tool-less `pal-inference` agent, which keeps PAL's plugin rules out of the reply; Gemini Flash low (small) / high (medium). The run's conversation files are deleted afterwards |

If no CLI binary is available, the dispatcher falls back to `PAL_ANTHROPIC_API_KEY` (Haiku via the Anthropic API) or `PAL_OPENAI_API_KEY` (OpenAI API). `canInfer()` returns `false` only when both routes are unavailable — handlers then skip silently.

### Recursion Defense (Three Layers)

Spawning a CLI from inside a hook risks the child re-triggering the same hooks, leading to an infinite spawn loop. Three defenses, all active at once:

1. **CLI flags** — Mirrors PAI's pattern: `--setting-sources ''` and `--tools ''` strip the child of its hook config and tool access entirely (claude, opencode equivalents).
2. **Sentinel env var** — `PAL_SPAWNED_INFERENCE=1` is set on every spawn. Hook entry points call `exitIfSpawnedInference()` and bail before doing any work.
3. **Depth counter** — `PAL_SPAWN_DEPTH` increments per hop; the circuit breaks at `MAX_DEPTH=1`. Belt-and-suspenders for the above.

The `CLAUDECODE` env var is unset *scoped to the child process only* (not deleted from the parent's environment) so the spawned `claude` CLI doesn't think it's nested inside another Claude session.

### Detached Inference Pattern

Long inference calls (entity extraction, agenda, skill check) run via `spawnDetachedInference()`. The parent hook spawns a detached child with `--run <args>` and returns immediately; the child runs inference and writes its results to disk. Where the child needs the transcript, the parent writes it to a hand-off file first, and the child reads and unlinks it. The session note is not one of them: no model writes it, so it runs inside the hook.

```
StopOrchestrator
  │
  └─► detachEntityExtraction(transcript, sessionId)
        └─► [child] inference → memory/knowledge/
```

The orchestrator returns in milliseconds; subscription-CLI cold-start latency no longer blocks the user's next prompt.

### Resilience

- **Empty-abort retry** — If a CLI returns an empty stdout (burst-concurrency race), retry once with 500–1500ms jitter
- **Test kill-switch** — `PAL_INFERENCE_DISABLED=1` (preloaded by `test/setup.ts`) short-circuits all inference so tests never spawn real CLIs
- **Per-call attribution** — Every inference call logs `caller=X sessionId=Y` so debug.log makes routing trivially auditable
- **Doctor probes** — `pal cli doctor` actually invokes each route and reports which agents are correctly wired

---

## Security Architecture

### Fail-Open Design

`SecurityValidator.ts` runs on PreToolUse for Bash commands. It blocks known-dangerous patterns but never prevents legitimate work:

- **Blocked**: `rm -rf /`, `chmod 777`, known secret file paths, command injection patterns
- **Allowed**: Everything else passes through
- **On error**: The hook exits silently — a broken security hook never blocks the user

### What's Protected

- Dangerous shell commands (recursive deletes, permission changes)
- Known secret file paths (.env, credentials, key files)
- Command injection patterns in arguments
- Git hooks: a command that skips or switches them off (`--no-verify`, `git commit -n`, `core.hooksPath`, `HUSKY=0`, `SKIP=…`) is refused; the user can still run it themselves

### What's NOT Protected

PAL does not implement:
- Network-level security (no firewall, no proxy)
- File encryption (memory is plaintext on disk)
- Access control (anyone with filesystem access can read memory)

Users are responsible for securing their own machine and API keys.

---

## Cross-Platform Architecture

### Agent Abstraction

```
src/targets/
├── claude/          # Claude Code specific
│   ├── install.ts   # Register hooks + skills in ~/.claude/settings.json
│   └── uninstall.ts
├── opencode/        # opencode specific
│   ├── install.ts   # Register hooks + skills in opencode config
│   ├── uninstall.ts
│   └── plugin.ts    # opencode plugin interface
├── cursor/          # Cursor specific
│   ├── install.ts   # Register hooks + skills in ~/.cursor/
│   └── uninstall.ts
├── copilot/         # GitHub Copilot specific
│   ├── install.ts   # Write instruction files + update VS Code settings
│   └── uninstall.ts
├── codex/           # Codex specific
│   ├── install.ts   # Merge hooks into ~/.codex/hooks.json + skills + AGENTS.md
│   └── uninstall.ts
└── lib.ts           # Shared: JSON read/write, settings merge, TELOS scaffold
```

All five targets install hooks, skills, and AGENTS.md. Codex does not yet support subagents.

### Path Resolution

All paths resolve through `src/core/paths.ts`:

| Path | Default | Override |
|------|---------|----------|
| PAL home | `~/.pal` | `PAL_HOME` |
| PAL package | Auto-detected from source | `PAL_PKG` |
| Claude config | `~/.claude` | `PAL_CLAUDE_DIR` |
| opencode config | `~/.config/opencode` | `PAL_OPENCODE_DIR` |
| Cursor config | `~/.cursor` | `PAL_CURSOR_DIR` |
| Copilot config | `~/.copilot` | `PAL_COPILOT_DIR` |
| Codex config | `~/.codex` | `PAL_CODEX_DIR` |
| Antigravity CLI plugin | `~/.gemini/config/plugins/pal` | `PAL_GEMINI_DIR` (replaces `~/.gemini`) |
| Antigravity CLI settings (PAL's command allowlist only) | `~/.gemini/antigravity-cli/settings.json` | `PAL_GEMINI_DIR` |
| Agents dir | `~/.agents` | `PAL_AGENTS_DIR` |

### Portability Contract

- Core logic (`src/hooks/lib/`, `src/tools/`) has zero agent-specific imports
- Agent-specific code lives only in `src/targets/`
- Skills reference no agent-specific APIs
- Memory format is plain JSON/JSONL/Markdown — readable by any tool

---

## File Naming Conventions

| Type | Convention | Example |
|------|------------|---------|
| Skill directory | kebab-case | `extract-wisdom/`, `first-principles/` |
| SKILL.md | Uppercase | `SKILL.md` |
| Hook files | PascalCase | `LoadContext.ts`, `StopOrchestrator.ts` |
| Handler files | kebab-case | `session-name.ts`, `work-learning.ts` |
| Library files | kebab-case | `text-similarity.ts`, `signal-trends.ts` |
| Tool files | kebab-case | `session-summary.ts`, `token-cost.ts` |
| Memory files | date-prefixed | `2026-03-24.md`, `2026-03-24_weekly.md` |
| Template files | UPPER_SNAKE | `STEERING_RULES.md`, `MEMORY_SYSTEM.md` |
