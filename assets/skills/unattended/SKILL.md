---
name: unattended
license: MIT
description: "Runs a clear task list while the user is away, then leaves a report. Use when the user is leaving or going to sleep and wants work to continue."
argument-hint: "[return time] [tasks or goal]"
metadata:
  source: portable-agent-layer
  triggers:
    - "unattended"
    - "while I'm away"
    - "work on this while I sleep"
    - "overnight tasks"
    - "night task"
    - "until I'm back"
    - "I'm going to bed"
---

# Unattended run

Work through a clear agenda with nobody present to answer, then hand back a report. Three phases: agenda, run, report. A clear agenda starts the run, not a "go": start as soon as it is clear, and never before.

## Phase A — Agenda (before the user leaves)

1. Resolve the current project from the working folder (`pal cli project resume <slug>` when the user names one). Read its notes, open progress nodes and recent sessions: tasks come only from this project.
2. Take the tasks the user named; when they named none, draft candidates. Keep a task only if it can be finished alone, with no decision that only the user can make. For each kept task write: what it produces, how it will be checked (tests or a build when the project has them, a visual comparison, sources cited, a reread against the brief), rough time, and resource cost (memory, network, paid APIs). Flag dropped tasks with the decision they need.
3. Run `pal cli unattended rules`. It prints the rules every run in this project carries, and what the agenda has to say about them. `start` stores them; `--rule` adds more.
4. Check that the agenda is clear: every task has an outcome you can check. "Make the report better" is not clear. A task you drafted yourself is clear once the user has agreed to it, unless step 3 says otherwise. A return time or a place for the report (a file path, a page the project serves, or an artifact) that the user did not give holds nothing up: assume the likely one and say so in the agenda.
5. While a task is unclear, STOP: ask about it, in one question with your agent's ask tool, and start nothing, not even the clear tasks. In the same question ask for a missing return time or report place, and offer 1-2 fallback tasks for when the list is finished early (deterministic, low-risk work such as fixing lint warnings, adding missing tests, or updating documentation) and extra rules: no paid or keyed APIs, no downloads, memory caps on heavy commands, files or services that are off-limits. The answer returns to step 4.
6. Once it is clear, go on to Phase B in the same turn, without waiting for an answer. Pass on only fallbacks the user named or agreed to.

## Phase B — Run (once the agenda is clear)

1. Set the deadline about 30 minutes before the return time so the report is final when the user is back. Add up the Phase A times of the tasks and fallbacks into one estimate. Start the run:
   ```bash
   pal cli unattended start --until <HH:MM> --estimate <duration> --task "<task 1>" --task "<task 2>" --fallback "<fallback>" --rule "<extra rule>" --report <path|url>
   ```
   `pal cli unattended done` records the estimate next to the time the run took, so give your honest guess, not the time until the deadline. With enough past runs, `start` prints which share of their estimate they took: name it next to your estimate in the agenda, and never correct the estimate with it.
   Subagents are refused unless the user allowed them for this run: then add `--subagents <1-4>`, the most that may run at the same time, and name the number in the agenda.
   `start` ends by asking for the agenda: write it to the user as your next message, before any other step, and keep working without an answer. Then `pal cli progress open "<run title>"` for the run's progress node.
2. In a git repository, create the work branch. Take tasks in the agreed order, one at a time. With `--subagents`, hand out tasks that do not touch the same files, each to a subagent in its own worktree; review and test what it hands back before you log the task as done. While one is running you may end your turn: you are woken when it finishes.
3. For each task: `pal cli unattended log --task <n> "started"`, with its number in `pal cli unattended status`; do it; verify it the way Phase A agreed (when the project has tests, run them twice and break-check every new test; when it has a build, run it); in a git repository, commit. Then `pal cli unattended log --task <n> "<result> and how it was verified"` and `pal cli progress stopped "<next step>"`. Commits attach to the progress node on their own; do not attach them by hand.
4. Log every non-obvious decision with its reason at the moment of deciding: `pal cli unattended log "<decision>: <reason>"`.
5. Run `pal cli unattended status` between steps. Compare the minutes left with the estimated length of the next step; never start a step that cannot finish before the deadline, because a hook cannot interrupt a running command. Pick a shorter step or move to the report instead.
6. Write the report to the agreed location as soon as the first task lands, with "(draft)" in its title. Update it after every task so a crash leaves a usable report behind.
7. When the agreed tasks are finished, take the fallbacks in order, then do what the run's rules say about the time that is left. The Stop hook refuses to end the turn before `pal cli unattended done`, except while a subagent is running, so finishing early means moving on, not idling.
8. Treat every refused tool call as a rule: questions to the user and workflow calls are refused during the run, subagent calls too unless `--subagents` allows them, and after the deadline every working tool is refused except `pal cli` and writes to the report path. The refusal depends on the agent's tool names being known to PAL, so never ask, and never delegate beyond what the run allows, even when no hook stops you. Never work around a refusal; log it and continue with the next permitted step.
9. After a context compaction, run `pal cli unattended status` and resume from the last logged step. Agents with a compaction hook also get the run's rules, tasks and newest log entries re-injected; re-read them first.

## Phase C — Report (at the deadline)

1. Finalise the report, removing "(draft)". Sections, in order:
   - **Done** — each task, how it was verified, and its commits, test counts and build result where the project has them.
   - **Comparisons** — for visual work, reference next to result, with an honest "falls short" note where it does.
   - **Failed, skipped, reverted** — what, why, and what was reverted.
   - **Questions for the user** — each answerable in one line; only questions the notes could not answer.
   - **Unfinished work** — files left mid-change and what state they are in; in a git repository, the branch and its uncommitted files.
   Label every inference of your own as such ("my reading:", "unverified:").
2. If the report is served somewhere, open the served copy (the `playwright` skill, or fetch the URL) and confirm it matches the local file.
3. `pal cli progress done`, then `pal cli unattended done`.
4. When the user returns, reply first with a summary under 100 words: what landed, the report location, and the open questions. A list the run's rules ask for comes after it and does not count towards the 100. Then run `pal cli unattended end`.

## Output format

- Phase A ends with the start of the run and the agenda in short form (tasks, fallbacks, when it ends, report location, extra rules), or with one question about the unclear task. Nothing runs before the agenda is clear.
- Phase B produces the task results (commits on the branch in a git repository), `pal cli unattended log` entries, progress-tree updates, and the draft report at the agreed location.
- Phase C produces the final report with the five sections above and, on the user's return, a summary under 100 words naming the report location and the open questions.

## When to use

- The user is leaving (sleep, meeting, travel, the rest of the day) and wants work to continue with nobody there to answer.
- The user asks for an overnight or night task, or wants the work to keep going while they are away or until they are back.
- A list of self-contained tasks exists, or can be drawn from the current project, that needs no user decision mid-way.

## Do NOT use

- The user stays at the keyboard and only wants a time limit on the work: that is the `timebox` skill.
- A single long-running command that should run in the background and be checked later.
- Tasks that hinge on a decision only the user can make: propose them, flag the decision, and leave them out of the run.
