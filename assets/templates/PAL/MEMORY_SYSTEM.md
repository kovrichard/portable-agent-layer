# Memory System

PAL has its own memory system that persists across sessions AND across tools (Claude Code, opencode, Cursor, Copilot, Codex, Antigravity CLI). Always prefer PAL memory over any tool-native memory system.

## Layout

All memory lives under `~/.pal/memory/`. Every store PAL records to, with its group and folder, is listed in `src/bronze/bronze.ts` in the PAL package.

This machine's working state is not memory and lives beside it in `~/.pal/state/` (an install that has not run the move keeps it in `memory/state/`). It is never exported or synced: sessions, session names, the hooks' per-session files, collector cursors and scheduled-prompt marks. What regenerates (agenda, goal links, counts) lives in `~/.pal/cache/`.

```
memory/
├── adaptation/                         # Rules, opinions, the reaction audit's samples, eval sets
├── knowledge/                          # People, companies, research
├── relationship/
│   ├── opinions.json
│   └── opinions-context.md             # Approved opinions, rendered for native loading
├── learning/
│   └── failures/YYYY-MM/*.md           # Low-rating captures from older versions, no longer written or read
├── wisdom/
│   ├── frames/                         # Hand-kept notes
│   └── state/                          # Recurring patterns older versions found, no longer written or read
├── actor.json, actors/, machines/      # Who the user is and which machines they use; travels on purpose
└── commitments.json
```

`~/.pal/records/` holds what happened, one folder per store: `claim-checks/`, `ledger/`, `labelled-turns/`, `rule-events/`, `ratings/` and `rule-candidates/` (both kept from earlier versions, no longer written), `run-estimates/`, `reflections/`, `sessions-archive/`, `review-queue/`, `import-log/`, and `raw/claude/` for transcript copies. A home that has not run `pal cli migrate v14-records-stores` keeps these stores in their former folders under `memory/`, and PAL reads them there.

`~/.pal/records/bronze/` holds the bronze event log: `events/YYYY-MM.jsonl`, the text events point to in `event-text/`, and the whole result of each tool call in `tool-output/`, keyed by its tool_call event id (withheld for a call on a sensitive path). Export leaves out `event-text/` and `tool-output/`. A home that has not run `pal cli migrate v16-bronze-to-records` keeps them in `memory/events/` and `memory/content/`.

`~/.pal/work/` holds the user's work, one folder per store: `projects/<slug>/` (ISA.md and session history), `unbound-history/`, `progress-tree/`, `tasks/` for task ISAs and `schedules/`. A home that has not run `pal cli migrate v15-work-stores` keeps them under `memory/`, and PAL reads them there. `commitments.json` stays in `memory/` until the Discord checker reads it through `pal cli`.

`~/.pal/cache/` sits beside `memory/` and holds machine-local state that is rebuilt on the next read. Any file in it may be deleted at any time; nothing in it is a record, so export skips it.

- `claude-login.json`: when the Claude login expires.
- `health.json`: how many doctor findings fail and warn, and the worst one, written by every doctor report.
- `login-rejected.json`: when a background Claude call was last rejected and in which auth mode; the next call that succeeds deletes it.

## Where to write

Almost everything in `records/` and `state/`, and in `relationship/`, `learning/` and `wisdom/state/` under `memory/`, is hook-managed — **never edit these directly**. Use the relevant skill or tool instead.

| You want to capture | Go through | Lands at |
|---------------------|------------|----------|
| A rule the user states should hold from now on | `pal cli rule add-opinion`, with `--project` when it is meant for one project | `records/rules/rules.jsonl` |
| That a session worked on a project, one line a day with the session's name | Stop hook (automatic, no model) | `work/projects/<slug>/history.jsonl` |
| A mistake the user keeps correcting | Counted from the labelled turns (automatic); the draft waits for `pal cli rule approve` or `deny` | `rule_draft`, `rule_draft_shown` and `rule_decision` events in `records/bronze/events/`, the rule in `records/rules/rules.jsonl` |
| How the user received a reply: corrected, praised, approved, … | Reaction labels (automatic) | `records/labelled-turns/` |
| How a user turn went (pace, length, skimming, how it received the last reply) | Prompt-time interaction measurement (automatic, every agent; see the per-agent turn contract in SYSTEM_ARCHITECTURE.md); read it with `pal cli interaction report` | `turn` events in `records/bronze/events/` |
| A rolling sample of labelled messages, for auditing the reaction rules; it holds message text, so sync leaves it on its machine | Prompt-time interaction measurement (automatic, `reactionSampling`) | `memory/adaptation/reaction-samples.json` |
| Where a session's work stopped | `pal cli progress stopped`; for a session that left no note of its own, the Stop hook copies its last closing line, or the start of its last reply (no model), to the item it worked on; another session's note by hand stays unless this one recorded work there after it | `work/progress-tree/events.jsonl` |
| That nobody returns to an item of the progress tree | The day's first session start (automatic); `pal cli progress stale` shows what it closed and why, `pal cli progress enter <id>` brings an item back, `pal cli progress stale --undo` the newest pass | `work/progress-tree/events.jsonl` |

## Format conventions

- **Opinions**: One `when` situation and one imperative `steering` line each, stored as an append-only log in `records/rules/rules.jsonl` (each line a rule's whole state; the newest line per rule counts). The ones that apply everywhere are rendered to `relationship/opinions-context.md`; one with a `project` is only told to that project's sessions, at their start.

## When NOT to write

- Trivial exchanges (greetings, brief acknowledgments) → skip
- Anything already captured in TELOS → skip
- Anything that duplicates an existing opinion → skip
- Anything the user has not stated as a rule: PAL counts their corrections, and drafts a rule for their yes or no when one kind of mistake keeps coming back
