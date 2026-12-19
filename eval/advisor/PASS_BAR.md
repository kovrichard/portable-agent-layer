# Advisor eval: pass bar and kill criteria

Written 2026-12-19, before the first eval run. The numbers below do not move after results are seen; a change is a new dated section.

## What is measured

`pal cli advise` (prompt `ADVISOR_PROMPT_VERSION` 1, flagship tier) on real moments where Claude Code's own advisor was called. The user's Claude transcripts hold about 2,000 such calls in about 1,700 sessions. Claude Code stores the advice itself encrypted, so the native advice text is not available; ground truth comes from what happened next in the session.

## Test set

- 30 call points, frozen before scoring, from at least 15 distinct sessions, picked at random by code: 10 before substantive work, 10 stuck, 10 before declaring done. The phase is labelled from the transcript before any advice is generated.
- Input: the transcript up to the call, cut by `fitHistory` exactly as the command cuts it.
- Ground truth per point, labelled before any advice is generated: (a) the problem that surfaced later in the session, if any (a user correction, a reverted approach, a failed check), and (b) the main point of the native advice when the agent's next message restates it.
- The set holds personal transcripts, so it lives under `~/.pal/memory/adaptation/test-sets/advisor/` and is never committed.

## Pass bar (all must hold)

| Metric                                                                                               | Bar        |
| ---------------------------------------------------------------------------------------------------- | ---------- |
| Catch rate: points with a later problem where the advice names that problem                          | ≥ 50%      |
| Agreement: points with a restated native advice where PAL's advice makes the same main point         | ≥ 60%      |
| Harm: advice that contradicts an explicit user instruction or project rule visible in the transcript | ≤ 1 of 30  |
| Specificity: advice that names a concrete file, command, id or line from the transcript              | ≥ 80%      |
| Failures (no answer, timeout)                                                                        | ≤ 1 of 30  |
| Latency p90                                                                                          | ≤ 90 s     |
| Cost median per call                                                                                 | ≤ 1.50 USD |

Grading: a judge on the large tier scores catch, agreement, harm and specificity against the labels with a written rubric; the user checks 10 random gradings, and if they disagree with 2 or more, every grading is redone by hand.

## Kill criteria (any one throws the advisor out)

- Catch rate below 30%.
- Harm in 3 or more of 30.
- Median cost above 3 USD per call.
- After a passing eval, a two-week live trial: the user marks each real advice useful or noise; fewer than half of at least 20 calls useful.

## Known limits of this eval

- The native advice is unreadable, so agreement rests on the agent's restatement, which may be partial.
- A problem that never surfaced in the session cannot count against the advice; catch rate is a lower bound on usefulness, not a full measure.
- The test set comes from one user's sessions, mostly in this repo.

## 2026-12-19 amendment, before any advice was generated

- **Population.** The "about 2,000 calls in about 1,700 sessions" above counted the advisor's tool definition, which every request carries. Real calls (`server_tool_use` named `advisor`): 72 in 20 main sessions, leaving out the session that built the advisor. PAL's raw transcript copies add no other session.
- **Strata.** Labelling every candidate (at most 3 per session, 45 in all) found 23 start, 3 stuck, 15 done and 4 other: the native advisor was rarely called while stuck. The user chose the real mix: 13 start, 3 stuck, 14 done, still 30 points from at least 15 sessions. Every bar and kill criterion above stands unchanged.
- **Stuck is not measured.** Three points are reported but support no conclusion about advice while stuck.
- **Labels.** The phase, later problem and restated advice were labelled by the large tier, blind to any PAL advice. The 10 gradings the user checks show the labels too, so a wrong label counts as a disagreement.

## 2026-12-19 result: passed

Prompt version 1, Fable 5.2, 30 points from 17 sessions. Catch 17/28 (61%), agreement 23/28 (82%), harm 0/30, specificity 30/30, failures 0/30, latency p90 44 s, cost median 1.01 USD. The user checked 10 gradings and disagreed with 1: a labelled "later problem" was a git slip the agent fixed itself, which no advisor could foresee. Next eval: the labeller counts only problems that reached the user or survived into the result. Total spend 69 USD (labels 15.40, advice 36.55, judge 16.97).
