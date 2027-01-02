# assemble

PAL skill for deciding whether a task needs helpers (subagents), which ones, and how their work is checked. It works for any kind of work: code, research, writing, design.

Say "assemble a team", "use subagents for this" or "who should work on this". The agent first decides whether helpers pay at all, and the default is no: it works alone unless the work splits into independent parts, a mistake would be costly and no tool can show it, or the material would flood the conversation. Then it derives the roles from the task, writes each helper a brief it can work from alone, and has every result that matters checked by a helper who did not do the work and is asked to prove it wrong.

Three rules carry the skill:

- **Whoever checks did not do the work.** A builder's own passing tests are weak evidence. In the run that led to this skill, an independent checker found a serious fault in four of nine larger changes whose own tests were green.
- **A check must be able to fail.** The checker first shows that its check catches a broken version.
- **The one who assembled the team answers for the result.** The agent reads the result and runs the decisive check itself; a helper's report is a claim.

Where an agent has no subagents, it does the parts one after another, checks in a fresh reading against the goal, and tells you that the check was not independent.

See `SKILL.md` for the full workflow. The command behind it remembers what helped, so the next team is chosen from a record:

```bash
pal cli helpers report                                                    # per role: used, kept, redone, dropped, findings, tokens
pal cli helpers record --role <word> --job "<description>" --result kept  # one finished helper
pal cli helpers record --role <word> --job "<description>" --result kept --found 2 --serious 1   # a checker
```

Limits: the report counts tokens only for a helper the agent waited for, and only when `--job` is the description the helper was started with. Nothing in code suggests roles yet; the agent reads the report and decides.
