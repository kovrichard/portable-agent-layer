# Event log coverage

Which event each runtime can emit, read from the hook config PAL installs for it
(`assets/templates/settings.claude.json`, `assets/templates/hooks.*.json`,
`src/targets/opencode/plugin.ts`). A runtime gets only what its hooks expose; a
missing hook is recorded here, never synthesised from another event.

| Mark | Meaning |
| ---- | ------- |
| ✅ | Emitted, through the hook named |
| ⛔ | Unsupported: the runtime has no hook that carries this |
| ◻ | Not wired yet: the runtime has a hook, PAL does not listen to it |
| ? | Not yet checked against the runtime's own hook list |

## Hook events

| Event | Claude Code | opencode | Cursor | Copilot | Codex | Antigravity |
| ----- | ----------- | -------- | ------ | ------- | ----- | ----------- |
| `turn` | ✅ UserPromptSubmit | ✅ chat.message | ✅ beforeSubmitPrompt | ✅ userPromptSubmitted | ✅ UserPromptSubmit | ✅ PreInvocation |
| `repo_state` | ✅ UserPromptSubmit | ✅ chat.message | ✅ beforeSubmitPrompt | ✅ userPromptSubmitted | ✅ UserPromptSubmit | ✅ PreInvocation |
| `reply` | ✅ Stop | ✅ session.idle | ✅ stop | ✅ agentStop | ✅ Stop | ✅ Stop |
| `session_start` | ✅ SessionStart | ✅ session.created | ✅ sessionStart | ✅ sessionStart | ✅ SessionStart | ⛔ |
| `session_end` | ✅ SessionEnd | ⛔ | ✅ sessionEnd | ✅ sessionEnd | ✅ SessionEnd | ⛔ |
| `compaction` | ✅ PreCompact | ✅ session.compacted | ✅ preCompact | ✅ preCompact | ✅ PreCompact | ⛔ |
| `tool_call` ok | ✅ PostToolUse | ✅ tool.execute.after | ✅ postToolUse | ✅ postToolUse | ✅ PostToolUse | ✅ PostToolUse |
| `tool_call` failed | ✅ PostToolUseFailure | ✅ message.part.updated | ✅ postToolUseFailure | ✅ postToolUseFailure | ⛔ | ✅ PostToolUse `error` |
| `tool_call` denied | ✅ PermissionDenied | ✅ permission.replied | ⛔ | ⛔ | ⛔ | ⛔ |
| `permission_prompt` | ✅ PermissionRequest | ✅ permission.ask | ⛔ | ⛔ | ⛔ | ⛔ |
| `notification` | ✅ Notification | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| `hook_timing` stop | ✅ Stop | ✅ session.idle | ✅ stop | ✅ agentStop | ✅ Stop | ✅ Stop |
| `hook_timing` prompt | ✅ UserPromptSubmit | ⛔ in-process | ✅ beforeSubmitPrompt | ✅ userPromptSubmitted | ✅ UserPromptSubmit | ✅ PreInvocation |
| `hook_run` | ✅ every hook | ⛔ in-process | ✅ every hook | ✅ every hook | ✅ every hook | ✅ every hook |
| `pal_update` unattended | ✅ SessionEnd | ✅ server.instance.disposed | ✅ sessionEnd | ✅ sessionEnd | ✅ SessionEnd | ⛔ |

Each post-tool event has one PAL entry, `PostToolOrchestrator.ts`, which writes
the ledger's second half and the `tool_call` event. Claude Code alone registers
it twice: sync on edits for the ledger (`--only=ledger`), async on every tool for
the event (`--only=events`), so a tool call never waits on the event log.
opencode does both in-process.

`hook_run` is one event per PAL hook process, written on exit: the entry's name,
the hook event and session from its payload, the exit code, and the milliseconds
since the process started, so start-up and module loading count. `hook_timing`
times the handlers inside the prompt and stop hooks only. `outputChars` is all a
hook printed; `contextChars` is the part of it the agent hands to its model, by
that agent's hook documentation (`src/core/hook-model-text.ts`): added context, a
block's reason, and plain text at a session start or a prompt. An order to the
program, such as the command `rtk` swaps in, is output but not context. Runs
recorded before `contextChars` existed count in `pal cli context` only where the
event's one known reply shape says how much was context; the others are left out
and named there, and a hook's average skips the sessions they leave unmeasured.

A tool that throws in opencode never reaches `tool.execute.after`; its message
part turning to `error` is the only trace, and a call the user rejected there is
left to `permission.replied`. opencode has no event for a session ending:
`session.deleted` is the user deleting one, and `server.instance.disposed` is
the whole process. Its plugin runs in-process, so it starts no hook process
whose time could be measured. Antigravity fires PostToolUse for a failed call
too and says so only in `error`.

## Events PAL writes itself

These come from PAL code, not from a runtime hook, so every runtime has them.

| Event | Written when |
| ----- | ------------ |
| `inference_call` | PAL makes a model call of its own (`pal cli infer`, reaction labels, naming, …) |
| `advisor_call` | `pal cli advise` asks the tier or model the `advisor` setting names to review the session: prompt version, model, how many transcript entries were read, shortened or omitted, characters sent, and the failure (`off` when the setting refused it); the advice goes to the content store |
| `advisor_rating` | `pal cli advise rate` records the user's verdict on one piece of advice: the `advisor_call` id and `useful` or `noise` |
| `judge_call` | PAL asks a typed judgment (`judge()`: reactions, correction kinds, `pal cli judge`): mode, route, System One provider, model, tokens, cost, latency, failure, and both sides' answers |
| `rule_draft` | One kind of correction came back often enough and PAL looked for a rule: the kind, how many corrections were counted against which number, and the outcome: `drafted` with the rule's id, `not-mistakes`, `already-covered`, `nothing-shared`, `already-answered` (the user refused, retired or has the same words), `unusable` or `failed` (no answer to use), or `overtaken` (another session's draft was waiting by then); the model's answer goes to the content store |
| `rule_draft_shown` | A reply somebody reads names a waiting rule draft, at most once a day: the draft's id |
| `rule_decision` | The user approves, denies, adds, moves or retires a rule or an opinion, or a draft nobody answered is `lapsed`: its id, the decision and where it applies |
| `skill_check` | The work a skill was loaded for is over (the next skill, a new topic, at most 10 messages, or a day of silence; skills loaded with no work between them share it), looked at after a stop, at most every quarter hour and by one process at a time: the skill, a hash of its files at load time, how far the use was followed, what code counted, why a model was asked or not (`no-work` when nothing was done after the load), its verdict (could it be followed, was it useful, whose fault), model and cost. In shadow: read it with `pal cli skill checks`. The failing step and the suggested change go to the content store; what was counted and what was quoted are kept there as the ids of the events they stand in, with the ids of all the model was shown, so forgetting one of them reaches the check |
| `helper_run` | `pal cli helpers record` records a finished subagent: its role, whether its work was `kept`, `redone` or `dropped`, what a checker found, the progress tree item it is part of (`node`: the active one, else the one the session worked on last, else none) and the topmost item above that (`task`); the job goes to the content store |
| `pal_update` | A self-update runs or is skipped, including `pal cli update` |
| `pal_heartbeat` | The daily heartbeat is sent, fails or is skipped, with the exact payload sent |
| `migration_run` | A migration runs from install or `pal cli migrate`, a dry run or `--undo` included: its id, `done` or `failed`, and its migrated and skipped counts; the result lines go to the content store |
| `memory_move` | Recorded data is backed up, moved, rolled back, refused, undone or swept by a migration: counts, hash total and the manifest or archive name; the paths go to the content store |
| `prune` | A backup or a raw transcript copy is deleted under `retention`, by the stop hook, a collect, `pal cli backups prune` or `pal cli content prune`: its store, size, outcome and the window applied; the path goes to the content store |
| `commitment` | An ISC is kept, dropped, reopened or snoozed, from the CLI or the control room |
| `work_stale` | PAL closes a project's items nobody returned to (`closed`), says on its first pass what it would close (`announced`), or the user takes a pass back (`undone`): how many items, and for PAL's own two the limit in worked days and the two counts it was learned from; the item ids go to the content store |
| `entity_first_seen` | A person, company, idea or research topic first enters the knowledge store |
| `discord_nag` | The Discord bot reports a nag or its answer through `pal cli events discord-nag` |
| `repo_state` | Every prompt in a git checkout: the commit, branch and count of uncommitted files the prompt starts from |
| `minimum_run` | A minimum run starts, logs a round, has it scored by a fresh reader (`read`) or cannot (`unread`), sends a stop back (with the lens it used), reaches its floor, hits the push-back cap, or is ended (`early` when before the floor); `missed` counts the targets not reached yet, in a run that may pass its floor for them; the goal, bar, round text, the reader's scores next to the agent's, why no reader could score, and the reason for an end go to the content store |

## Signals carried as fields, not events

| Signal | Where it lives |
| ------ | -------------- |
| Subagent type, tokens, tool count | `tool_call.subagent*` on the Task / Agent call; no tokens or tool count for a subagent in the background, whose call returns before it has run |
| Skill loaded | `tool_call.skill` on the Skill call; `skillHash` there, or on the `turn` whose slash command named it, is the state of its files; its SKILL.md, its folder and the names of its other files go to the content store |
| Tool call of a subagent | `tool_call.agentId`, on Claude Code |
| Artifact published | `tool_call.tool` on the Artifact call |
| Web search / fetch domain | `tool_call.host` |
| MCP server | `tool_call.mcpServer` |
| Time to answer a permission prompt | `tool_call.promptWaitSec` |
| Mood, and whether PAL would have given the agent a hint about it | `turn.mood`, `turn.wouldHint`; the hint goes to the content store word for word, as `hint`. `turn.hinted` is true only on turns from when PAL still sent hints, which carry no `turn.wouldHint` |
| Time back after a notification | `turn.backAfterSec` |
| Language, pasted size, images, slash command | `turn.language`, `turn.pastedChars`, `turn.images`, `turn.command` |
| Whether a reply ended with the closing line, prompt-to-reply time | `reply.closingLine`, `reply.latencySec` |
| Response mode, on replies from before the modes were dropped | `reply.mode` |
| Timezone change | `session_start.tz` and `session_start.utcOffsetMin`, compared across sessions |
