# PAL — Portable Agent Layer

PAL is a persistent, cross-platform, cross-agent layer for portable AI workflows, memory, and accumulated knowledge. It runs inside any compatible AI coding agent (Claude Code, opencode, Cursor, GitHub Copilot, Codex, Antigravity CLI) as an interconnected set of skills, hooks, tools, memory, and configuration — all orchestrated by The Algorithm.

## How It Works

**CLAUDE.md** (or the agent equivalent) is the entry point — generated from a template by the CLI installer. It defines the closing line of a reply, The Algorithm's conditions, and the context routing table. The agent loads it natively every session. A SessionStart hook keeps it fresh automatically.

**The PAL home directory (`~/.pal/`)** contains all system documentation, user context (TELOS), memory, and tools. The rest of the system lives in the PAL package (`src/`) and the agent's config directory (`~/.claude/`, `~/.config/opencode/`, `~/.cursor/`, `~/.copilot/`, `~/.codex/`, or `~/.gemini/`).

## Directory Structure

```
~/.pal/                            # PAL home
  docs/                            # System documentation (engine-managed)
    MEMORY_SYSTEM.md               # Memory guidelines
    STEERING_RULES.md              # Behavioral rules
    WORK_TRACKING.md               # Work tracking reference
  tools/                           # Agent CLI tools (symlink → repo src/tools/agent/)
  skills/                          # Installed skills (symlinks → assets/skills/)
  telos/                           # User life context (TELOS)
    MISSION.md, GOALS.md, BELIEFS.md,
    CHALLENGES.md, STRATEGIES.md, IDEAS.md, LEARNED.md,
    MODELS.md, NARRATIVES.md
  settings.json                    # The user's configuration
  memory/                          # What PAL learned and recalls (knowledge, relationship, rules)
  records/                         # What happened, one folder per store (raw transcripts, ledger, ratings, history)
  work/                            # The user's work (projects, progress tree, task ISAs, schedules)
  state/                           # This machine's working state, never exported
  cache/                           # Rebuilt on the next read; safe to delete
  backups/                         # Archives and manifests written by migrations

<PAL package>/                     # The PAL codebase
  src/
    cli/                           # CLI entry point (pal command)
    hooks/                         # Session lifecycle hooks
      handlers/                    # Individual stop/prompt handlers
      lib/                         # Shared utilities
    targets/                       # Agent-specific installers (one folder per agent)
    tools/                         # Standalone CLI tools
  assets/
    skills/                        # Bundled skills (16+)
    templates/PAL/                 # Templates for PAL home files
```

The four data folders, `memory/`, `records/`, `work/` and `state/`, are described in SYSTEM_ARCHITECTURE.md under "Data Folders".

## Core Subsystems

### The Algorithm
Five conditions that say when complex work is finished: done was written down first, premises were checked, the reach is known, two failed fixes led to a new diagnosis, and every item has evidence. How to get there is the agent's judgment. They stand in the agent's instructions, under "Finished Work".

### The Closing Line
Every reply ends with one line, `🗣️ <assistant's name>: <summary>`. It is the whole reply only when there is nothing else the user needs; a warning, an open point or the next step goes above it. A reply has no other fixed form. PAL logs whether each reply ended with it, and `pal cli interaction report` shows the share.

### Skills (`assets/skills/`)
Bundled skills installed into the agent's skill directory. Each has a `SKILL.md` defining triggers, workflows, and capabilities. Skills are the primary capability unit — they tell the AI what it can do and when to do it.

### Hooks (`src/hooks/`)
Event hooks across the session lifecycle:
- **SessionStart** → `LoadContext.ts` — inject dynamic context, regenerate CLAUDE.md if stale
- **UserPromptSubmit** → `UserPromptOrchestrator.ts` — rating capture, session naming
- **PreToolUse** → `SecurityValidator.ts` — block dangerous commands; `SkillGuard.ts` — block false-positive skill matches
- **Stop** → `StopOrchestrator.ts` — work tracking, progress tree, project history, backups
- **SubagentStop** (Claude Code) → `SubagentStop.ts` — frees the subagent's place in an unattended run

### Memory (`memory/`)
Persistent storage across sessions:
- **adaptation/** — Rules drafted from the user's corrections, and approved opinions
- **relationship/** — The approved opinions, rendered for native loading
- **failures/** — Low-rating session context dumps from older versions

### Tools (`src/tools/`)
CLI utilities: `pal cli rule` (review rules and opinions), `pal cli analyze` (learning analysis), `pal cli usage` (token usage tracking), `pal cli export` / `pal cli import` (state portability).

### TELOS (`telos/`)
From Greek τέλος (télos) — end, purpose, goal. The persistent personal context that orients PAL around who the user is and what they're working toward: mission, goals, beliefs, challenges, strategies, ideas, learnings, mental models, narratives. Managed via the telos skill.

### Security (`SecurityValidator.ts`)
Hook-based security: validates Bash commands and file operations against dangerous patterns. Fail-open design — blocks known-dangerous operations without breaking legitimate work.

## Startup & Context Loading

At session start, three things happen:
1. **CLAUDE.md** loads natively (identity, closing line, conditions of finished work, routing table)
2. **`loadAtStartup` files** from `~/.pal/settings.json` are loaded by `LoadContext.ts`
3. **Dynamic context** injected by `LoadContext.ts`: crystallized principles, tracked opinions (≥85%), recent interaction notes, learning digest, signal trends, failure patterns, active work summary — each toggleable in `~/.pal/settings.json → dynamicContext`

All other documentation loads on-demand via the routing table in CLAUDE.md.

## CLI

```
pal                          # Start agent session with auto-summary on exit
pal cli init                 # Scaffold PAL home + install hooks
pal cli install [--claude]   # Register hooks/skills for Claude Code
pal cli install [--opencode] # Register hooks/skills for opencode
pal cli install [--cursor]   # Register hooks/skills for Cursor
pal cli install [--antigravity] # Register hooks/skills for Antigravity CLI
pal cli uninstall            # Remove hooks/skills
pal cli status               # Show configuration
pal cli doctor               # Check prerequisites and health
pal cli export [path]        # Export user state to zip
pal cli import [path]        # Import state from zip
pal cli update               # Update PAL
```

## Cross-Platform & Cross-Agent

PAL is designed to work identically across:
- **Platforms:** macOS, Linux, Windows
- **Agents:** Claude Code, opencode, Cursor, GitHub Copilot, Codex, Antigravity CLI (all full: skills, hooks, instructions, subagents)
- **Environment overrides:** `PAL_HOME`, `PAL_PKG`, `PAL_CLAUDE_DIR`, `PAL_OPENCODE_DIR`, `PAL_CURSOR_DIR`, `PAL_COPILOT_DIR`, `PAL_CODEX_DIR`, `PAL_GEMINI_DIR`, `PAL_AGENTS_DIR`

## Extending PAL

- **Add a skill:** Use the `create-skill` skill or manually create `assets/skills/<name>/SKILL.md`
- **Add startup files:** Append to `~/.pal/settings.json → loadAtStartup.files`
- **Add user context:** Create files in `~/.pal/telos/`
- **Toggle dynamic context:** Set keys in `~/.pal/settings.json → dynamicContext` to `false`
- **Choose how much the agent does on its own:** `pal cli mode` opens a slider for the project of this folder, `pal cli mode --default` for every project without a level of its own; a new session picks it up. Only the user changes it. The levels are `reactive` (the default), `proactive`, `delivering` and `autonomous`; the last two are not switched on yet and work like `proactive`. `pal cli mode report` counts how much of the unasked work you kept, and `pal cli mode powers` how often you said yes to a push, merge, release or deletion
