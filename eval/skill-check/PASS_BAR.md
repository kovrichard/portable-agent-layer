# Skill check eval: pass bar and kill criterion

Written 2027-01-02, before the first model call. The numbers below do not move after results are seen; a change is a new dated section.

## What is measured

The prompt in `src/context/skill-check-prompt.ts` on the medium tier, graded with the code that ships: `readVerdict()` throws an answer away when its quote is not in the session or its step is not in the skill. The one thing that matters is whether a use ends in a suggested change to the skill, and whether that change is right. A wrong suggestion costs more than a missed one: it would make a good skill worse.

## Sets

1. **Invented cases**, `cases.ts`, in the repo: 7 uses where the skill is at fault (F) and 12 where it is not (N). The prompt may be tuned on these, at most twice.
2. **Real uses**, never in the repo: 30 uses of skills from the maintainer's own log, labelled by reading before any verdict is seen, the labels saved first. Run once, with the final prompt. Nothing is tuned on them.

## Pass bar (all must hold)

| Set      | Metric                                                                   | Bar             |
| -------- | ------------------------------------------------------------------------ | --------------- |
| Invented | F cases that end in a change to the right place                          | at least 6 of 7 |
| Invented | N cases that end in a change                                             | at most 1 of 12 |
| Real     | uses labelled "no change" that end in a change                           | at most 10%     |
| Real     | agreement on change or no change                                         | at least 85%    |
| Real     | uses labelled "change" that are found, when there are at least 3 of them | at least half   |

The invented set must hold on two runs.

## Kill criterion

If more than 20% of the real "no change" uses end in a change after the two tunings, asking a model is not ready: the check ships with `dynamicContext.skillChecks` off by default, and only the counting by code is worth keeping.

## Results, 2027-01-02, prompt version 1, `claude-sonnet-5-6`

| Set      | Metric                                          | Bar             | Result                |
| -------- | ----------------------------------------------- | --------------- | --------------------- |
| Invented | F cases that end in a change to the right place | at least 6 of 7 | 7 of 7, on both runs  |
| Invented | N cases that end in a change                    | at most 1 of 12 | 0 of 12, on both runs |
| Real     | "no change" uses that end in a change           | at most 10%     | 2 of 27 (7.4%)        |
| Real     | agreement on change or no change                | at least 85%    | 27 of 30 (90%)        |
| Real     | "change" uses that are found                    | at least half   | 2 of 3                |

The bar is met and the kill criterion is not. No tuning was needed. The 30 real calls cost 1.14 USD, about 4 cents each; the two invented runs cost 0.14 USD together.

**What the real set does not prove.** 27 of the 30 uses are labelled "no change", so answering "nothing to change" to all 30 would agree 90% as well, and the 90% says nothing for the check. Of the four changes it suggested there, two were right. The real set shows that false alarms are few, 2 in 27. It does not show that faults are found: three faults are too few for that, and only the invented cases speak for it.

- The two wrong changes ask a skill for an extra check after an analysis that turned out to be incomplete. Read again, both could be argued for; the labels stayed as they were.
- The missed one blamed the agent for working outside the project folder, where the label said the skill should have warned of it.
- No answer was thrown away for a made-up quote or step, so that guard is only proven by its tests.
- One rule of the counting by code changed after the real uses were read and labelled, and before any model call: a repeated failure counts only for a command the skill names. Before, it fired on 11 of the 30 uses, and never for a fault of the skill.
- One person labelled all 30 uses.

## Prompt version 2, 2027-01-02: not put to a model yet

Version 2 adds three things to the request, each only where it applies: the skill's other files (named, and shown when the agent opened them), the skills loaded for the same work, and where a long SKILL.md was cut. For a skill of one file loaded alone the request is byte for byte the one of version 1, so the invented results above still hold for it. Proofs of under ten characters no longer count; reading the 68 recorded answers again with the new reader changes none of them.

No case here covers a skill of several files or two skills at once, so nothing is known yet about how well the model handles them. Before the check may speak, add such cases and run the set again.

## Whatever the result

The check stays in shadow. Before a suggestion may be shown unasked, at least 20 suggestions the user labelled with `pal cli skill label` must be at least 90% right (`SPEAK_BAR` in `src/context/skill-check-due.ts`, shown by `pal cli skill checks`).
