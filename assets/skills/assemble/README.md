# assemble

PAL skill for deciding whether a task needs helpers (subagents), which ones, and how their work is checked. It works for any kind of work: code, research, writing, design.

Say "assemble a team", "use a few subagents" or "have another agent check this". The agent first decides whether helpers pay at all, and the default is no: it works alone unless the work splits into independent parts, a mistake would be costly and no test or build would show it, or the material would flood the conversation. Then it derives the roles from the task, writes each helper a brief it can work from alone, and has every result that matters checked by a helper who did not do the work and is asked to prove it wrong. When the agent can do the work itself, that checker is the whole team.

Three rules carry the skill:

- **Whoever checks did not do the work.** A builder's own passing tests are weak evidence: they show only what they test.
- **A check must be able to fail.** An error planted in a copy of the work shows whether the checker would see one.
- **The one who assembled the team answers for the result.** The agent reads the result and runs the decisive check itself; a helper's report is a claim.

Where an agent has no subagents, it does the parts one after another, checks in a fresh reading against the goal, and tells you that the check was not independent.

See `SKILL.md` for the full workflow. The command behind it remembers what helped, so the next team is chosen from a record:

```bash
pal cli helpers report                                                    # per role: used, kept, redone, dropped, findings, tokens
pal cli helpers record --role <word> --job "<description>" --result kept  # one finished helper
pal cli helpers record --role <word> --job "<description>" --result kept --found 2 --serious 1   # a checker
```

Each helper is recorded once, with the total of all rounds. Recorded again in the same task, it stays one helper with its newest result and its highest numbers; a number that was too high is taken back with `pal cli evidence forget <id>`.

Limits: the report knows tokens only for a helper that Claude Code waited for, and only when `--job` is the description of one subagent call in that session. Nothing in code suggests roles yet; the agent reads the report and decides.
