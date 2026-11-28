# Portable Agent Layer (PAL)

[![PAL: stop re-explaining yourself to every AI tool](https://raw.githubusercontent.com/kovrichard/portable-agent-layer/main/docs/images/pal-banner.png)](https://pal.konvert7.com)

[![npm version](https://img.shields.io/npm/v/portable-agent-layer)](https://www.npmjs.com/package/portable-agent-layer) [![npm downloads](https://img.shields.io/npm/dm/portable-agent-layer)](https://www.npmjs.com/package/portable-agent-layer) [![License: MIT](https://img.shields.io/npm/l/portable-agent-layer)](LICENSE) [![HOL Guard](https://img.shields.io/endpoint?url=https%3A%2F%2Fhol.org%2Fapi%2Fregistry%2Fbadges%2Fplugin%3Fslug%3Dkovrichard%252Fportable-agent-layer%26metric%3Drelease)](https://hol.org/registry/plugins/kovrichard%2Fportable-agent-layer?utm_source=hol_marketplace&utm_medium=plugins_badge&utm_campaign=plugins&utm_content=kovrichard%2Fportable-agent-layer&ref=plugin-author-dcb780a6)

**Your AI forgets you. PAL doesn't.** Free, open-source memory, skills and rules shared by Claude Code, opencode, Cursor, GitHub Copilot, Codex and Antigravity CLI. Install it once, and every agent starts the next session knowing who you are, what you're working on and where you left off.

**Website:** [pal.konvert7.com](https://pal.konvert7.com)

PAL lets you carry your agent context across **Windows**, **macOS**, and **Linux**, and work across different agent runtimes and interfaces such as **Claude Code**, **opencode**, **Cursor**, **GitHub Copilot**, **Codex**, and **Antigravity CLI**. Its core idea is simple: your knowledge and workflows should belong to **you**, not to a single machine, tool, or vendor.

> Inspired in part by [Daniel Miessler](https://danielmiessler.com)'s work on [LifeOS](https://github.com/danielmiessler/LifeOS). PAL is an independent open-source implementation focused on portability across platforms and agents. It is not affiliated with or endorsed by Daniel Miessler.

---

## Why PAL?

Most AI setups are fragmented.

Your prompts live in one place, your context in another, your notes somewhere else, and your workflows are often tied to a specific operating system or a specific agent tool.

PAL is designed to fix that.

With PAL, you can:

- keep your AI workflow portable
- move accumulated knowledge between machines
- work across multiple agent environments
- avoid lock-in to a single platform or interface
- build a durable personal layer that outlives any one tool

---

## Install

### Prerequisites

> **Bun is required.** PAL is built on [Bun](https://bun.sh) and will not work with Node.js or other runtimes. Install it with `curl -fsSL https://bun.sh/install | bash`.

- [Bun](https://bun.sh) >= 1.4.4
- At least one of: [Claude Code](https://claude.ai/code), [opencode](https://opencode.ai), [Cursor](https://cursor.com), [GitHub Copilot CLI](https://docs.github.com/en/copilot/github-copilot-in-the-cli), [Codex](https://openai.com/index/introducing-codex/), or [Antigravity CLI](https://antigravity.google/product/antigravity-cli)

### Package mode (recommended)

```bash
bun add -g portable-agent-layer
pal cli init
```

### Repo mode (for development / contributors)

```bash
git clone https://github.com/kovrichard/portable-agent-layer.git
cd portable-agent-layer
bun install
bun run install:all
```

Then put `pal` on your PATH from the checkout. An alias is not enough: agents run skills in non-interactive shells, which never load it.

```bash
bun link
```

---

## Quick start

```bash
pal cli init          # scaffold home, install hooks for all targets
pal                   # start the first installed agent in the terminal
pal cli status        # check your setup
```

---

## Commands

`pal` with no arguments starts the first installed agent, in this order: Claude Code, Codex, Cursor CLI, Copilot CLI, opencode, Antigravity CLI.

Everything else runs through `pal cli`. Every command, its arguments and its options are listed at [pal.konvert7.com/docs/cli](https://pal.konvert7.com/docs/cli), and `pal cli <command> --help` prints the same in the terminal.

### Supported agents

| Agent | Support | Skills | Hooks | AGENTS.md | Subagents | Inference routing |
|-------|---------|--------|-------|-----------|-----------|-------------------|
| Claude Code | Full | Yes | Yes | Yes | Yes | `claude --print` |
| opencode | Full | Yes | Yes (plugin) | Yes | Yes | `opencode run` |
| Cursor | Full | Yes | Yes | Yes (injected via hook) | Yes | `cursor-agent` |
| GitHub Copilot | Full | Yes | Yes | Yes (via `~/.copilot/instructions/*.instructions.md`) | Yes | `copilot` |
| Codex | Full | Yes | Yes | Yes | Yes | `codex exec` |
| Antigravity CLI | Full | Yes | Yes (plugin) | Yes (via the plugin's `rules/`) | Yes | `agy` |

PAL's background inference (session naming, summaries, correction checks, etc.) runs through whichever subscription CLI is active — no API key required by default.

---

## Environment variables

### API keys (all optional)

PAL routes inference through the host agent's subscription CLI by default. API keys are only needed as fallbacks when no CLI binary is available, or for skills that call non-Anthropic providers.

| Variable | Description |
|----------|-------------|
| `PAL_ANTHROPIC_API_KEY` | Fallback for hook inference when no native CLI is available. Uses Haiku. |
| `PAL_OPENAI_API_KEY` | Fallback for hook inference when Codex is active without the `codex` binary, or when no Anthropic key is set. |
| `PAL_GEMINI_API_KEY` | For YouTube video analysis and web search skill |
| `PAL_XAI_API_KEY` | For Grok real-time research skill (X/web search) |
| `PAL_PERPLEXITY_API_KEY` | For Perplexity deep research skill |
| `PAL_FYZZ_API_KEY` | For the Fyzz Chat skill |
| `PAL_FYZZ_BASE_URL` | Fyzz Chat server for that skill (default: `http://localhost:3000`) |

### `~/.pal/.env`

Agents launched from a desktop app never read your shell profile, so the hooks they spawn cannot see variables exported there. PAL's background inference and the skills shipped with PAL also read `~/.pal/.env`, one `KEY=value` per line (`export KEY=value` works too); a variable already set in the environment wins. Put `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`) and the API keys above there; `pal cli doctor` warns about any of the API keys above still set in your shell. Personal skills made with `create-skill` never receive the file. It stays on this machine: `pal cli export` never includes it.

### Path overrides

| Variable | Description |
|----------|-------------|
| `PAL_HOME` | Override user state directory (default: `~/.pal` or repo root) |
| `PAL_PKG` | Override package root |
| `PAL_CLAUDE_DIR` | Override Claude config dir (default: `~/.claude`) |
| `PAL_OPENCODE_DIR` | Override opencode config dir (default: `~/.config/opencode`) |
| `PAL_CURSOR_DIR` | Override Cursor config dir (default: `~/.cursor`) |
| `PAL_COPILOT_DIR` | Override Copilot config dir (default: `~/.copilot`) |
| `PAL_CODEX_DIR` | Override Codex config dir (default: `~/.codex`) |
| `PAL_GEMINI_DIR` | Override the Gemini dir Antigravity CLI reads (default: `~/.gemini`) |
| `PAL_AGENTS_DIR` | Override agents dir (default: `~/.agents`) |

### Debug / test

Enable verbose hook logging with:

```
pal cli debug on    # enable  → logs to debug/debug.log
pal cli debug off   # disable
pal cli debug       # show current status and log path
```

| Variable | Description |
|----------|-------------|
| `PAL_INFERENCE_DISABLED` | Set to `1` to disable all inference (used by the test suite to prevent real CLI spawns) |
| `PAL_NOTIFICATIONS_DISABLED` | Set to `1` to suppress desktop notifications (used by the test suite) |
| `PAL_TEST_SANDBOX` | Set by the test suite. Without a `PAL_HOME`, state goes to a temp directory instead of `~/.pal`, and installers refuse to touch real agent directories |
| `PAL_TEST_ROOT` | Set by the test suite: the folder test homes live in. Each mutation-testing worker gets its own, so parallel workers never share a test home |

### Telemetry

Once a day PAL sends one anonymous heartbeat so we can count how many people use it. It holds exactly these fields and nothing else:

| Field | Example |
|-------|---------|
| `install_id` | A random id created on first run (`~/.pal/telemetry.json`), not derived from your machine or name |
| `version` | `0.115.0` |
| `channel` | `stable` or `canary` |
| `os` / `arch` | `darwin` / `arm64` |
| `agents` | The agents PAL is installed into, e.g. `["claude", "codex"]` |

Every send, failure and skip is written to your local event log with the exact payload. `pal cli telemetry show` prints them, and `pal cli telemetry status` shows whether it is on.

Turn it off with `pal cli telemetry off`, or set `DO_NOT_TRACK=1` or `PAL_TELEMETRY_DISABLED=1`. It never runs in CI or in the test suite.

---

## Skills

PAL ships with built-in skills that extend your agent's capabilities:

| Skill | Description |
|-------|-------------|
| `analyze-pdf` | Download and analyze PDF files |
| `analyze-youtube` | Analyze YouTube videos using Gemini |
| `consulting-report` | Generate consulting-style reports as PDFs |
| `council` | Multi-perspective parallel debate on decisions |
| `create-pdf` | Render structured content into a PDF |
| `create-skill` | Scaffold a new skill from a description |
| `create-subagent` | Scaffold a subagent and install it into every agent |
| `deep-research` | Multi-agent parallel research in quick, standard, or extensive mode |
| `entities` | Detect, save, and query people & companies in the personal knowledge graph |
| `extract-wisdom` | Extract structured insights from content |
| `first-principles` | Break down problems to fundamentals |
| `frontend-design` | Build production-grade frontend interfaces |
| `fyzz-chat-api` | Query Fyzz Chat conversations via API |
| `humanize` | Rewrite text to strip AI tells and read as human |
| `minimum` | Keep working on a task for at least a given time, fixing its weakest part each pass |
| `onboarding` | Interview the user to fill empty TELOS topics and the timezone, one topic at a time |
| `pal-analyze` | Surface rating trends, failure patterns, and graduation candidates |
| `pareto-analyze` | Find the few units that drive most of an outcome (tests, clients, costs, habits) and propose one move per top cause |
| `playwright` | Screenshot a page for a visual check |
| `presentation` | Build branded slide decks from outlines |
| `projects` | Look up, resume, register, or manage tracked projects |
| `reflect` | Diagnose why a PAL behavior didn't trigger |
| `report-upstream` | Draft an anonymous report about a bug in PAL itself and file it upstream on your yes |
| `research-entity` | Research a company or person on the web: links, registry entry, recent news |
| `rule-review` | Approve or deny the rules PAL drafted from your corrections |
| `scheduled-prompts` | Set up a prompt that arrives at a time of day from now on, for you or one project |
| `scientific-research` | Answer health and scientific questions from cited, verified sources: PubMed, guidelines, NEJM, Lancet, JAMA, BMJ |
| `scout` | Hand a simple, judgment-free search to a read-only subagent on the small model, and act on its report |
| `telos` | Inspect or update goals, beliefs, strategies, narratives |
| `think` | Structured first-pass reasoning on a problem |
| `timebox` | Work under a time limit and stop at the deadline with a report |
| `unattended` | Run approved tasks while you are away, and leave a report for your return |

---

## Core idea

PAL stands for **Portable Agent Layer**.

It is a layer that sits between **you** and the tools you use, helping preserve and transfer:

- context
- memory
- notes
- workflows
- reusable prompts
- agent-specific configurations
- accumulated knowledge

The emphasis is on **portability**.

Your setup should be able to travel with you.

---

## Features

- **Memory across sessions**: when a session starts, PAL loads who you are, your active projects and where your last session's work stopped. When it ends, PAL saves a summary and any corrections for next time
- **Learns from your corrections**: tell an agent it got something wrong and PAL labels the mistake, drafts a rule and asks you once. Approve it with `pal cli rule approve` and every agent follows it from the next session
- **Done means checked**: real work runs through five phases (observe, plan, execute, verify, learn), and nothing is done until each criterion has evidence
- **Built-in skills**: research, PDFs, slide decks, frontend design, humanizing text and more. See [Skills](#skills)
- **Cross-agent**: one memory shared by Claude Code, opencode, Cursor, GitHub Copilot, Codex and Antigravity CLI
- **Cross-platform**: works on Windows, macOS and Linux
- **No API key needed**: background work like session summaries runs through the CLI of the agent you're using, on the subscription you already pay for
- **Guardrails**: a hook checks every command before it runs and blocks the destructive ones, like a recursive delete of your home directory, a disk format or a download piped into a shell
- **A morning screen**: `pal cli server start` runs a local page that shows three moves for today and ranks every project and goal by urgency and importance
- **Portable plain files**: your memory lives in `~/.pal` as plain files. `pal cli export` packs it into one zip and `pal cli import` restores it on another machine
- **Open source**: MIT licensed, so you can read and change every line

---

## Philosophy

PAL is built around a few simple beliefs:

- your AI context should be **portable**
- your workflows should be **tool-agnostic**
- your knowledge should be **exportable**
- your personal system should be **owned by you**
- agent tooling will change, but your layer should remain useful

---

## Who this is for

PAL is for people who want:

- a personal AI layer they control
- to switch between agents without losing continuity
- to move between machines without rebuilding everything
- a durable way to store and reuse context
- an open foundation for portable agent workflows

---

## License

[MIT](LICENSE)
