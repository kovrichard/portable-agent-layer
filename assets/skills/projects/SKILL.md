---
name: projects
license: MIT
description: "Manages projects and their ISC tickets. Use proactively when the user names a project or \"this repo\", or asks about tickets, ISCs, tracking or priorities."
argument-hint: "[list | create | resume | add-next | add-blocker | add-decision | update-section | criteria | isa-init | complete | archive | pause]"
metadata:
  source: portable-agent-layer
  triggers:
    - "projects"
    - "isc"
    - "isa"
    - "my projects"
    - "what am i working on"
    - "my priorities"
    - "track this"
    - "resume the project"
    - "resume project"
    - "where are we"
    - "open ticket"
    - "open iscs"
    - "file ticket"
    - "file it as a ticket"
    - "file a ticket"
---

Manage the user's project registry. Each project lives at `~/.pal/work/projects/{slug}/ISA.md` (`memory/projects/` on a home that has not run `pal cli migrate v15-work-stores`). Frontmatter holds operational state (next steps, blockers, handoff); the body holds ISA spec sections (Problem, Goal, Criteria, Context, Decisions, etc.). The Stop hook auto-touches `updated` whenever the cwd resolves into a registered project — just *being* in the project keeps it warm.

## CLI

All operations go through the canonical CLI:

```bash
pal cli project <command> [args]
```

Output is JSON.

| Command | Purpose |
|---------|---------|
| `list` | All registered projects with status, path, updated, stale flag, and counts |
| `create [name] [--path PATH] [--objectives "a;b;c"] [--serves KIND] [--serves-note "..."]` | Register a project. Defaults: name=basename(cwd), path=cwd. Slug must be `[a-z0-9_-]+`. KIND is `goal`, `revenue` or `fun` |
| `serves <name> <goal\|revenue\|fun> [note]` | Set what the project is for, after the fact |
| `resume <name>` | Print the lean project view — frontmatter, body sections, and open-ISC titles (full ISC text via `show-isc`) |
| `add-next <name> "text"` | Append a next step (array, instantly appendable) |
| `add-blocker <name> "text"` | Append a blocker (array, instantly appendable) |
| `add-decision <name> "decision" "rationale"` | Log a timestamped decision entry to the Decisions section |
| `rm-next \| rm-blocker <name> <index>` | Remove a next/blocker entry by zero-based index |
| `update-section <name> <section> "content"` | Set an ISA body section (problem, goal, criteria, vision, constraints, out_of_scope, context, decisions, changelog) |
| `criteria <name>` | Print the Criteria section (verifiable success conditions) |
| `set-path <name> <new-path>` | Update the registered path |
| `rename <name> <new-name>` | Rename a project; the old name stays an alias that resolves to it and cannot be reused |
| `add-isc <name> --title "<at most 8 words>" [--attach-to <node>] [--idea] "text"` | Append a new open ISC to Criteria and link it to the active progress node, or the one `--attach-to` names; the title is required. With `--idea` it is an idea: noted, not committed to, kept out of every open list |
| `promote-isc <name> <id>` | Turn an idea into an open ISC with the same id |
| `list-isc <name> [--all \| --closed \| --retired \| --ideas]` | List open ISCs (default), or the archived, retired or idea sets |
| `show-isc <name> <id>` | Print one ISC: the progress node it belongs to first, then its title, full text and every node that worked on it |
| `edit-isc <name> <id> "new text"` | Rewrite an ISC's wording, keeping its id and state |
| `complete-isc \| reopen-isc <name> <id>` | Archive a finished ISC, or pull one back into the open set |
| `retire-isc <name> <id> [--by <id>]` | Close an ISC that stopped being valid, not as done |
| `ticket-log check \| adopt \| rebuild <name>` | Compare the ticket log with bronze, record what bronze lacks, or rewrite the log from bronze |
| `scaffold-task-isa <title>` / `complete-task-isa <slug>` | Create and close a one-shot task ISA in `work/tasks/` |
| `isa-init <name>` | Mark a project as ISA-initialized |
| `complete <name>` / `archive <name>` / `pause <name>` / `unpause <name>` | Status transitions |
| `rm <name>` | Delete the project directory entirely |

## ISA Sections

The body of each ISA.md holds spec sections. Use `update-section` to set them:

| Section | Key | What goes here |
|---------|-----|---------------|
| Problem | `problem` | Why this project exists; the pain or gap being addressed |
| Goal | `goal` | What success looks like (may be bullet list) |
| Criteria | `criteria` | Open ISCs (Ideal State Criteria) — testable done conditions. Holds only the open set; completing an ISC moves it to the Changelog |
| Vision | `vision` | Long-horizon aspiration beyond the immediate goal |
| Constraints | `constraints` | Non-negotiable limits (budget, time, tech, compatibility) |
| Out of Scope | `out_of_scope` | What this project explicitly does NOT cover |
| Context | `context` | Stable facts / references (e.g. "reference impl lives at ~/pai") |
| Decisions | `decisions` | Auto-managed by `add-decision`; dated bullet list |
| Changelog | `changelog` | Archive of completed ISCs (`complete-isc` moves them here under a dated `### Archived` heading) plus any milestone notes |

**ISC archive model.** `complete-isc` does not just check a box — it moves the ISC line out of Criteria and into the Changelog archive, so Criteria always reflects exactly the open work and never bloats the context loaded at session start. `list-isc <name>` shows open ISCs by default; pass `--closed` (archived only) or `--all` (open + archived) to read finished ones. `reopen-isc` pulls an archived or retired ISC back into the open set. `edit-isc <name> <id> "new text"` rewrites an ISC's wording in place, keeping its id and state — use it to sharpen a vague criterion instead of closing and refiling. `retire-isc <name> <id> [--by <id>]` closes an ISC that stopped being valid: it files under a `### Retired` heading as `[~]` rather than claiming the work was done, and `--by` records the superseding ISC. A retired ISC counts as neither open nor done, is listed with `--retired`, and keeps its id reserved so no future ISC can reuse it.

## Routing

| Intent | Action |
|--------|--------|
| "what am I working on", "my projects", "priorities" | `list` — summarize active and recently-touched projects |
| "tell me about <project>" | `resume <name>` — present current state, highlight blockers and next steps |
| "register this" / "track this" / cwd is unregistered work | `create` (default the name from cwd basename, confirm before writing) |
| "store under <project>: X" / "note on <project>: X" | Pick the field — durable reference → `update-section <slug> context "..."`, work item → `add-next`, obstacle → `add-blocker`. If unclear, ask. |
| "we decided X because Y" | `add-decision <name> "X" "Y"` |
| "handoff for <project>" / "next session pick up at X" | `pal cli progress stopped "<text>"` (the progress tree, not the project record) |
| "set the goal for <project>" / "describe the problem" | `update-section <name> goal "..."` or `update-section <name> problem "..."` |
| "what are the criteria for <project>" / "what counts as done" | `criteria <name>` |
| "mark X complete" / "X is done" | `complete <name>` |
| "park <project>" / "pause <project>" | `pause <name>` |
| "archive <project>" | `archive <name>` |

## Proactive registration

When SessionStart context flags the current cwd as unregistered (e.g. `💡 cwd <path> is not yet registered; suggest registering if substantive work begins`) **and** the user starts substantive work (not just "hi"), surface the suggestion conversationally before the second tool call:

> "I see we're in `<basename>` and it's not registered yet — want me to add it as a project?"

- **Default name** = the FULL last path segment of cwd, lowercased. For `/repos/portable-agent-layer` → `portable-agent-layer`. Never split on `-`.
- **Confirm before creating.** Never auto-create without explicit user approval ("yes", "do it", "register").
- **Capture context in conversation.** If the user accepts but doesn't volunteer a goal, ask one short question, or infer from the last few messages and confirm.
- **Ask what it serves.** One question, at registration: is this moving a stated goal forward, a way the work could pay, or kept for its own sake? Pass the answer as `--serves goal|revenue|fun` with a six-word `--serves-note`. It is the only thing that ranks the project against the others, and PAL will guess it later if you skip it — a guess the user then has to correct.

### When NOT to suggest registration

- cwd has no project marker (`.git`, `package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`, etc.) — it's a notes folder, not a project.
- The user is clearly browsing or doing a one-off task.
- An ancestor of multiple registered projects is the cwd (e.g. a generic dev root) — that's browse mode by design.
- You're unsure. Err toward not registering.

## Append-as-you-go

When the user describes next steps, blockers, or decisions during normal work, invoke the relevant subcommand to keep state current — that's the dynamism this system is built for. Don't invoke for fleeting comments, hypotheticals, or things the user is just thinking through. Wait for a clear declarative ("let's add X", "Z is blocking us"), not a question or musing.

**ISC ids.** A new ISC gets an 8-character id, shown like a git hash: `list-isc` gives each ticket's whole `id` and the `shown` start (4 characters, more only when two tickets start alike). Show the user `shown`. Every command takes a whole id or a start of 4 characters or more; a start two tickets share is refused with both listed.

**Teammates' tickets.** In a team that shares tickets, a project also lists the tickets teammates filed for the same repository. Their `list-isc` entries carry `by` (such as `by Nora` or `closed by Nora`); always show it. They can be edited and closed like your own.

A new ISC is linked to the active progress node when it is filed. When work starts on an existing open ISC, link it to the active node with `pal cli progress attach isc <id>`. When that node is finished, the session context offers the ticket for closing; keep ISC ids out of commits and PRs, which other people read.

## Examples

**Storing a reference under an existing project**
```
User: "store under <project> that a reference implementation exists in this repo"
→ Identify the project from `list` (or by name)
→ Durable reference, not a task → update-section
→ pal cli project update-section <slug> context "Reference implementation lives in this repo"
```

**Registering the current repo**
```
User: "track this project"
→ Default name from cwd basename, confirm with user
→ Ask what it serves: a goal, a way it could pay, or fun
→ pal cli project create --path "$(pwd)" --objectives "first objective; second objective" --serves revenue --serves-note "could be sold as a service"
```

**Correcting what a project is for**
```
User: "<project> isn't a toy, it's the thing I'd actually sell"
→ pal cli project serves <slug> revenue "the one I would sell"
```

**Logging a decision**
```
User: "we decided <decision> because <reason>"
→ pal cli project add-decision <slug> "<decision>" "<reason>"
```

**Setting the goal and criteria**
```
User: "set the goal for pal to 'ship ISA support with full test coverage'"
→ pal cli project update-section pal goal "ship ISA support with full test coverage"
```

**Completing a project**
```
User: "mark <project> as complete"
→ Confirm
→ pal cli project complete <slug>
```

## Anti-patterns

- **Don't dump the full ISA.md.** Summarize. The user can ask for the raw payload.
- **Don't write without confirming the field choice on ambiguous "store" requests.** A context fact sticks forever; a next step implies follow-up — these are different commitments.
- **Don't edit ISA.md files directly.** Always use the CLI — it timestamps `updated` and keeps the schema valid.

## Rules

- Always check `list` (or `resume <name>`) before writing — match an existing project rather than spawning a near-duplicate.
- Slugs are `[a-z0-9_-]+`. Rename a project only with `rename`, never by moving its folder or editing its ISA.md.
- The Stop hook handles `updated` automatically when cwd matches `path` — no manual touch needed just to mark a project alive.
- **Always announce a new ISC with the 🎟️ emoji — every single time, no exceptions.** Whenever you open an ISC (`add-isc`), report it back to the user on its own line prefixed with the ticket emoji and the ISC number, e.g. `🎟️ ISC #71 — <title>`. In a reply that is only the closing line, put it inside that line. This holds in every reply, however short; opening an ISC without the 🎟️ marker is a defect. An idea (`add-isc --idea`) is announced the same way with 💡, e.g. `💡 Idea #k7m2 — <title>`.
- **Idea or ticket.** When the user says "note this", add an idea unless it has a done-when and a commitment; only those are tickets. Ideas never load into working context.
