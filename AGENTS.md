# AGENTS.md

Working notes for any AI agent contributing to this repository.

> User-facing intro lives in `README.md`. This file is for agents — start here.

## Principles

These rank above every other rule in this file. Every new feature is designed against them, and a change that breaks one says which one and why. Some already hold, some are in progress, some are not followed yet; that is a reason to move code toward them, not to treat them as optional.

1. **Every decision is audited, denials and failures most of all.** The audit trail is how PAL builds its in-house ontology. Log the actor wherever it can be known.
   - **Raw** is what an agent recorded itself: its session transcripts, copied as they are, in the agent's own format. PAL keeps a copy for every agent that writes one and, by default, keeps it after the agent deletes its own. Raw sits below bronze: bronze is filled from it, never the other way round.
   - **Retention** is the user's choice: a window they set deletes old raw copies that bronze has already read. Each deletion is an event in bronze.
   - **Bronze** is one append-only log of events plus the text they point to, in PAL's own format, the same for every agent. It is always written; no setting turns it off. Nothing in it is edited or deleted; a correction is a newer event. `src/bronze/bronze.ts` lists every store PAL records to, grouped as raw, bronze and outside bronze.
   - **Silver and gold** are every system built from bronze, filtered by forget and similar rules. Silver exists where it pays: a table must be at least 5x smaller than the bronze it reads. Stats and every page the server shows (Wrapped, the control room) must read silver; debugging tools, collectors and small-volume decision code may read bronze directly. Any of them can be deleted and rebuilt by replaying bronze; a store holding something bronze lacks breaks this principle. A system that needs something only raw holds brings it into bronze first. The stores that `src/bronze/bronze.ts` lists outside bronze are the open work of bringing them into bronze.
   - **Redaction** is the other exception, in raw and in bronze: on the user's approval, an event's text is blanked, the matching text in raw with it, and a new event records who redacted it and when. The event itself stays.
2. **Deterministic checks over inference wherever possible.** Hooks and regex rules decide first; a model is asked only when code cannot decide. Every model verdict lands in bronze, so a later rule that agrees with it can take over.
3. **`pal cli` for everything.** No per-model calls, no custom transcript saving, no custom anything. PAL writes the adapters; skills and background inference reach them through `pal cli` commands, one interface for all agents.
   - Adapters are the only code that knows an agent exists. Everything else goes through `pal cli`, including hook entry points and every inference call.
   - Callers ask for a tier (`small`, `medium`, `large`, `flagship`), never a model id. The adapter maps the tier to the active agent's model.
4. **Background prompts are evaluated and backtested, never guessed.** This covers deterministic classifiers too.
   - The pass bar and the kill criteria are written down before the eval runs.
   - A new prompt or rule starts in **shadow mode**: it runs and its verdicts land in bronze, but nothing acts on them until it passes a backtest against that data.
5. **Two systems hold what PAL learns from working with the user.** The progress tree holds what we work on; the opinion system holds how the user works, with TELOS as the user's stated input to it. A new learned store becomes part of one of them, or its design says why not. Two stores sit outside, and the other principles still bind them:
   - **Settings:** what the user sets explicitly. Not learned; every change is a decision in bronze.
   - **The knowledge store:** facts about the world (people, companies, research). Silver over bronze, not a model of the user.
6. **Irreversible actions are approved by the user.** Anything that cannot be undone or that leaves this machine: redacting bronze, a push or deploy, a message sent on the user's behalf, deleting what bronze does not hold.
7. **Reversible actions may be auto-applied.** Each one lands in bronze with its actor, has a working undo, and is shown to the user. One that changes agent behavior broadly, such as a new rule, still goes to the user unless it has passed shadow mode.
8. **Numbers about a user's habits are learned, not hard-coded.** When to close, remind, suggest or check comes from a small algorithm over that user's own history.
   - It has a safe value without data, a lower and an upper bound, and a backtest on real history.
   - The user can see the number and the reason for it, and can turn it off.
   - Limits for safety, privacy and money are never learned.

## What is PAL

The Portable Agent Layer is cross-platform, cross-agent infrastructure for carrying personal AI context (TELOS, memory, skills, hooks) between machines and between AI runtimes (Claude Code, opencode, Cursor, Copilot, Codex, Antigravity CLI). It ships as a CLI (`pal`) plus a curated set of skills, hooks, and tooling that targets each agent's native config format.

Two layers carry most of the work:

- **`src/`** — the `pal` CLI (entrypoint `src/cli/index.ts`), the runtime hooks PAL installs into other agents (`src/hooks/`, shared helpers in `src/hooks/lib/`), per-agent install/uninstall logic (`src/targets/<agent>/`), and the tools an agent invokes at runtime (`src/tools/`).
- **`assets/skills/<name>/`** — the skills PAL ships. Each is self-contained: `SKILL.md` (the spec YOU follow), a human-facing `README.md`, usually `tools/*.ts`, and optional `template/`, `demo/`, `theme-base/`, `vendor/`.

One directory is easy to misread: `.agents/` holds *this repo's* dev gates and is not the PAL runtime hooks in `src/hooks/`.

When PAL is installed, `~/.pal/skills/<name>/` may be a directory junction back to `assets/skills/<name>/`. Edit at the repo source path, never the `~/.pal/...` path — the junction can mask whether you're touching tracked files.

## Running and testing

This repo uses [Bun](https://bun.sh) ≥ 1.4.4 — never `npm`, `pnpm`, or `node`.

```bash
bun install                                     # frozen on CI
bun run test                                    # full suite
bun run test --fast                             # every test that starts no subprocess, in about 2 s
bun run test --spawn                            # only the *.spawn.test.ts files
bun test test/cli.spawn.test.ts                 # one file
bun test test/cli.spawn.test.ts --test-name-pattern "scaffolds telos"  # one test by name
```

Run the whole suite through `bun run test`, never a bare `bun test`: the wrapper runs each file isolated, while a bare run shares state across files and fails about a hundred tests that pass alone.

A test that starts a subprocess (`Bun.spawn`, `node:child_process`) lives in a `*.spawn.test.ts` file; anywhere else the `test/setup.ts` preload fails it, which keeps `--fast` fast.

Git started by a test, directly or by a CLI it runs, refuses to work inside this repository and its worktrees (`test/lib/real-repository.ts`), which protects the config they share: run git in a fixture repository under `.test/`. It does not stop a push from a fixture to this checkout's path, which can create a branch here, `git config --file`, or code that writes into `.git` itself. A test that only reads this checkout calls `allowGitInTheRealRepository()` first.

Run the CLI against a sandbox with `bun run sandbox .test/sandbox -- cli init`: it puts the PAL home and every agent folder (`.claude`, `.codex`, …) inside the sandbox folder. Never sandbox with `PAL_HOME`: it relocates the user's real PAL, so `init` or `install` with it wires the real agents to that folder. `HOME` does not help either, because Bun's `homedir()` ignores it. `.test/cli.spawn/home/` is wiped at the start of `bun test test/cli.spawn.test.ts`. Every test home lives under `.test/`, one folder per test file, built by `test/lib/test-home.ts`. Tests set up only for themselves and never tear down; the framework (`test/setup.ts`) points `TMPDIR` at a per-process folder and removes it in `afterAll`, so a run, passing or failing, leaves nothing in the system temp folder. A run killed before `afterAll` has its folder removed by the next run.

Nothing that starts Claude Code, a test or a one-off experiment, may leave a transcript in `~/.claude/projects`: PAL copies every transcript from that folder into `~/.pal/memory/content/claude`, and prompt-watch reads both as real sessions. Run `claude -p` with `--no-session-persistence`, or point `CLAUDE_CONFIG_DIR` at a folder under the test home.

The control room's page is the one part of `src/` that is built rather than served from source: Bun's CSS bundler passes Tailwind's `@theme` / `@utility` directives through as unknown at-rules, so `vite.config.ts` builds `src/tools/control-room/ui/` into `ui/dist/`, which is gitignored and emitted at `prepack`.

```bash
bun run build:ui   # vite build — the server serves ui/dist, and builds it on start if missing
bun run dev:ui     # vite dev with hot reload, proxying /api to a running control room
```

## Gates

Every gate runs through lint-staged: `bun run gates` is `lint-staged --all --fail-on-changes`, so it never stashes or stages anything. Each `.lintstagedrc.mjs` holds the gates of its folder and runs them in that folder, in parallel; a folder with its own toolchain (a nested `bun.lock`, a `Cargo.toml`) gets its own `.lintstagedrc.mjs` with its language's gates. The root one runs Biome, `tsc`, knip, jscpd, klint, madge, the LF, exact-version, lockfile and secretlint checks; `assets/skills/consulting-report/.lintstagedrc.mjs` installs the report template and type-checks, knips and madges it and the demo data. To add a gate, add one line to the right `.lintstagedrc.mjs`.

| Stage                          | Runs                                                        |
| ------------------------------ | ----------------------------------------------------------- |
| Every agent Stop               | `bun run gates`                                             |
| `pre-commit` and CI            | `LINT_STAGE=commit bun run gates`: also the template's `next build` and `bun run test --fast` |
| `pre-push` and CI              | `bun run test`, the full suite                              |
| CI only                        | mutation testing, pkg-e2e, doctor-fixes, browser-smoke      |

`bun run check-write` and `bun run lf:fix` fix what `check` and `lf` report.

## The `.agents/hooks/` system

`.agents/hooks/gates.ts` is wired into the Stop / session-end event of each agent configured here. It is a thin call into `run-hook.ts`, which does the subprocess plumbing and skips the gates when `git status` is empty — so a conversational turn that changed nothing costs a single git call. A failing gate makes `run-hook.ts` exit 2, which the agent treats as a blocked session-end: it must fix the underlying issue before it can stop. Before the gates, `fix-layout.ts` runs `biome format --write` and `klint --fix=safe` on the changed files only, from this checkout's `node_modules`, or not at all when they are not installed. When that rewrote a file, the hook blocks that one stop and names it, even if every gate passes, so re-read a named file before editing it. Fixes that can change behaviour stay with the gates, which only report them. Antigravity CLI is the exception: it gets a Stop `continue` reply with exit 0, and it runs the gates from `.agents/`, so its commands are relative to that folder. Claude Code's `SubagentStop` passes `--subagent`, which gates a subagent only in its own git worktree; one sharing the main checkout is covered by the parent's `Stop`. The same gates also run as a `PreToolUse` hook on `SubagentHandback`, because a subagent that has already handed its report back cannot be resumed, so Claude Code drops its `SubagentStop` block. A `PreToolUse` hook (`.agents/scripts/agent-isolation.ts`) refuses to launch a subagent that can edit files from the main checkout unless it has `isolation: "worktree"`; in a linked worktree it may share the checkout, because `--subagent` gates it there; read-only types may always share.

| Agent           | Config file                 | Event          |
| --------------- | --------------------------- | -------------- |
| Claude Code     | `.claude/settings.json`     | `Stop`, `SubagentStop` |
| Cursor          | `.cursor/hooks.json`        | `stop`         |
| Codex           | `.codex/hooks.json`         | `Stop`         |
| Copilot         | `.github/hooks/gates.json`  | `agentStop`    |
| opencode        | `.opencode/plugins/lint.ts` | `session.idle` |
| Antigravity CLI | `.agents/hooks.json`        | `Stop`         |

Git hooks in `.husky/` enforce the same gates independently of any agent: `pre-commit` runs the commit stage, `pre-push` runs `bun run test`, and `commit-msg` runs commitlint — so commit messages must be conventional commits.

## Branches and releases

Open pull requests against `canary`, not `main`. semantic-release publishes every `feat` / `fix` merged into `canary` as a prerelease (`0.112.0-canary.N`) on the npm `canary` tag, without a changelog entry or release commit. A stable release is one merge of `canary` into `main`; afterwards merge `main` back into `canary` so it continues from the new version. `pal cli update --canary` switches an install to the canary channel, which plain `pal cli update` and auto-update then follow until `pal cli update --stable`.

## Coding rules

These are project-wide. Every PR follows them; agents enforce them as they write code.

### File edits go through the edit tools, never through the shell

Change files with the `Edit` / `Write` tools (or your agent's equivalent). Do not
edit files with `sed -i`, `perl -i`, `patch`, an interpreter heredoc, or a shell
redirect into a tracked file. Reading, searching and running commands through the
shell is unchanged — this rule is about writes only.

Two reasons, and the second is the one that matters here:

- A shell write is opaque. `sed -i` and a `python3` heredoc leave no record of what
  the file looked like before, so nothing downstream can say what changed. An `Edit`
  call carries `old_string` and `new_string`, which is a before/after state for free.
  This repo is building an action ledger (ISC-3) that depends on exactly that.
- On Claude Code these are not equally scrutinised. Working-directory edits are
  auto-approved, while every shell command goes to the auto-mode classifier — so a
  shell write is the slower path *and* the invisible one.

`.claude/settings.json` denies the unambiguous in-place editors (`sed -i`, `perl -i`,
`patch`, `truncate`, `dd`, `ed`). That list is a backstop, not the rule — it cannot
catch an interpreter heredoc or a redirect without also blocking legitimate reads and
build output, so the rule above is what actually governs.

### A subprocess entrypoint is glue, not logic

A file at the top level of `src/hooks/` is only ever spawned by an agent. It exports
nothing, so no test can import it and Stryker's instrumentation never sees it run —
its logic can be deleted outright and the suite stays green.

So an entrypoint is: read stdin → parse → **one call to an exported library
function** → write stdout. Everything else belongs in `src/hooks/lib/`, where the
suite imports it directly. The spawn seam still earns one smoke test per entrypoint;
it stops being the only test. `src/hooks/PostToolOrchestrator.ts` is the pattern in four lines.

Two klint rules hold the line, both scoped to `src/hooks/*.ts` alone: no unexported
`function` declaration, and a 90-line ceiling. `src/hooks/handlers/**` is deliberately
out of scope — a handler exports its entry point, so its private helpers are ordinary
encapsulation.

### Every capability is a `pal cli` command

This is how principle 3 applies to code. Skills, hooks, the control room and outside programs reach PAL through `pal cli …`,
never through a raw script path (`bun …/tools/x.ts`) or a direct agent call
(`claude -p`, `codex exec`, `copilot`). The command owns the platform and agent
differences: which agent is active, its flags, its model per tier, Windows shims.
`pal cli infer` is the pattern: one command, every agent's route resolved inside.

So a new capability ships as a `pal cli` command first, and a skill that uses it only
says which command to run. When the active agent cannot do something (no web search,
say), the command says so plainly instead of degrading silently. Existing raw script
calls move behind `pal cli` as they are touched.

### Other house rules (already enforced by tooling)

- No assignment in expressions (e.g. `while ((m = re.exec(s)) !== null)` — Biome catches it; use `Array.from(s.matchAll(re), ...)` or `for (const m of s.matchAll(re))`).
- Bun stdlib APIs over Node-style polyfills where both exist.
- No personal information (usernames, real names, employer/project codenames, absolute home paths) in any file under `assets/skills/` or `src/`. Personal context belongs in private memory only — see `.agents/skills/author-pal-skill/SKILL.md` for the rule. One exception: the public address of a service PAL ships with as its default, such as the hosted dyepack API, may be named in `src/`; a user can always override it.
- One skill = one job. If a skill needs branching like "for case A do X, for case B do Y," it's two skills.

## Documenting code

- Writing comments is generally discouraged.
- Writing comments longer than the code they describe is forbidden.
- Use descriptive variable and function names instead.
- Klint breaks if code is overly commented. Violating this rule just wastes tokens and time.

## Context injection architecture

PAL uses a 3-tier system to keep the hook's dynamic output small while ensuring each agent receives full context natively.

| Tier | What | How | Written |
| ---- | ---- | --- | ------- |
| **1 — Operational** | CLAUDE.md / AGENTS.md — identity, closing line, finished work, routing | Loaded natively by each agent at startup | On install / AGENTS.md change |
| **2 — Semi-static** | Opinions, steering | `@imports` (Claude Code), `instructions[]` (opencode), `.mdc` rules (Cursor), `.instructions.md` (Copilot), plugin `rules/` (Antigravity) | Written by `writeContextDigests()` at session stop and after every decision on a rule |
| **3 — Dynamic** | Scope rules of the project's mode, the project's own opinions, progress tree, relationship notes, active projects | Hook stdout via `LoadContext` → `buildSystemReminder()` | Injected fresh each session |

**Single registry.** All semi-static sources are defined in `src/context/semi-static.ts` via `getSemiStaticSources()`. Adding one entry there propagates automatically to: CLAUDE.md `@imports`, opencode `instructions[]`, Cursor `.mdc` filenames, Copilot `.instructions.md` filenames, Antigravity plugin rule filenames, and the session-stop digest writer. No other files need touching.

**Rules that depend on the mode.** How much the agent does unasked is a setting per project (`mode`), while tier 2 is one file for all projects. So a rule that differs between reactive and proactive lives in `src/context/mode.ts`, once per mode, and never in `STEERING_RULES.md`: a session hears only its own mode's rules. Code asks that table for what it needs and never compares mode names, so a level only adds a row. The levels, in order, are `src/core/modes.ts`. `delivering` and `autonomous` carry powers (push, merge, release, delete, spend, settle a question) that stay closed until each is added to `OPEN_POWERS`; until then those two behave exactly like `proactive`. `pal cli mode report` reads the reply section the proactive rules ask for, so its heading is one constant (`src/core/unasked-section.ts`) that the rule and the reader share.

**Opinions of one project.** For the same reason an opinion saved with `--project` is never in the digest: `src/context/project-opinions.ts` tells it to that project's sessions in the reminder, which only Claude Code and Codex get again after a compaction. Code that reads opinions asks for a `RuleScope` (`src/opinions/adaptation-rules.ts`), and `src/progress/project-names.ts` gives the one of a folder or a slug, former names included.

## Common workflows

| Task | Where to look |
| ---- | ------------- |
| Add a new skill (shared, ships in repo) | `.agents/skills/author-pal-skill/SKILL.md` — repo-only scaffolder (symlinked into `.claude/skills/` and `.cursor/skills/`, like `klint-rules`) that writes into `assets/skills/` with the shared-skill rules baked in. (The shipped `create-skill` is the downstream counterpart: it scaffolds a user's *private* skill into `~/.pal/skills/`.) |
| Add a new agent target | `src/targets/<agent>/install.ts` + `uninstall.ts`; register in `src/cli/index.ts`. |
| Add a new tool | `src/tools/<area>/<tool>.ts` with `import.meta.main` guard so it stays testable. |
| Look up an agent's hook events, settings, or how its pre-tool hook blocks | `assets/templates/PAL/AGENT_HOOKS.md` (installed as `~/.pal/docs/AGENT_HOOKS.md`) — links to every agent's hook and settings docs, where PAL installs, and each deny shape. Read it before searching the web. |
| Add a runtime PAL hook | `src/hooks/<name>.ts`; the install routine in `src/targets/*/install.ts` wires it into the target agent's config. |
| Add a semi-static context source | Add one entry to `getSemiStaticSources()` in `src/context/semi-static.ts`. That's it. |
| Run only doctor on a deck | `bun assets/skills/presentation/tools/doctor.ts <deck-dir>` |
