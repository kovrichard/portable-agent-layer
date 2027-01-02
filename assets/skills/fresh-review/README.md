# fresh-review

PAL skill for having finished work (a pull request, a branch, a document, a plan) reviewed by one helper (subagent) that did not make it, before you are asked to accept it. You should not have to read a large diff to decide; the review answers for you.

Say "fresh review", "independent review" or "review it against the goal". The agent collects the goal in your words, the done criteria, what must not happen and your limits, and hands them to a reviewer together with the work. The reviewer sees neither the conversation nor the maker's reasons. The reviewer tries the result in a sandbox or a copy and tries to prove that a criterion is not met. You get a verdict in one line, each criterion with its evidence, and the findings worst first.

Three rules carry the skill:

- **The goal is the measure, not the diff.** A normal code review reads changes for bugs; this one asks whether the result does what was asked.
- **Trying beats reading.** The reviewer runs the work with its own inputs, or opens a document's sources. Green tests alone are not evidence.
- **A report is a claim.** The agent confirms each finding before fixing it, shows you the ones it rejects, and stops after two rounds.

Merging, publishing, sending and spending stay with you: the skill never accepts the work itself. Where an agent has no subagents, it checks in a fresh reading against the goal and tells you that the review was not independent.

A review is not cheap: 1 to 6 minutes and 50,000 to 200,000 tokens, depending on the size of the work. It is not for small changes that a test or a look would settle. At PAL's proactive level the agent runs it unasked before asking you to accept larger work; at the reactive level only when you ask, or after offering it in one line.

See `SKILL.md` for the full workflow. Each review is recorded, so you can see whether reviews still find things:

```bash
pal cli helpers record --role reviewer --job "<description>" --result kept --found 2 --serious 1   # one finished review
pal cli helpers report                                                                             # per role: used, kept, findings, tokens
```

Limits: one reviewer cannot cover very large work, and the agent names the part that was not looked at. The report knows tokens only where the agent logs them for a subagent call.
