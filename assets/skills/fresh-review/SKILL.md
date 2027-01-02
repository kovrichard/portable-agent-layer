---
name: fresh-review
license: MIT
description: "Has one helper that did not make the work test it against its goal. Use when larger finished work is about to go to the user for acceptance."
argument-hint: <the finished work>
metadata:
  source: portable-agent-layer
  triggers:
    - "fresh-review"
    - "fresh review"
    - "review it against the goal"
    - "independent review"
    - "second pair of eyes"
    - "before I accept this"
---

# Fresh review

Have $ARGUMENTS (a pull request, a branch, a document, a plan) reviewed by one helper (subagent) that did not make it, before the user is asked to accept it. The reviewer judges the result against the goal, not the diff for bugs, so the user does not have to read the work to decide.

## Workflow

1. **Tell the user the cost in one line before you start.** Say 1 to 6 minutes and 50,000 to 200,000 tokens, depending on the size of the work, or the tokens in the `reviewer` row of `pal cli helpers report` when it knows them. When a test or a look would settle the question, stop here and do that instead.
2. **Collect what the work is measured against**, from the conversation, the ticket (`pal cli project show-isc <project> <id>`) and the progress tree (`pal cli progress`):
   - the goal, in the user's own words;
   - the done criteria;
   - what must not happen;
   - the user's limits.

   When no done criteria exist, derive them from the goal, mark each as derived, and show them in your reply. Ask the user only when the goal itself is unclear.
3. **Write the brief so the reviewer can work from it alone.** It inherits nothing. Put in:
   - the goal, the criteria and the must-not-happens;
   - where the work is, and that the reviewer leaves it unchanged: it reports, you fix;
   - its public description, when it has one, and that every sentence of it is to be checked;
   - what was decided on purpose, so it is not reported as a fault;
   - every limit, in the user's words: no pushing, publishing or messages; no paid calls; never the user's real data or live settings; where the sandbox is and the exact command or variable that keeps every script inside it; which heavy processes it may run;
   - for large work, what to look at first, ordered by risk;
   - the task in step 4 and the report in step 5.

   When the project has no sandbox, give the reviewer a copy to run in: a git worktree for a branch, a copied folder for anything else. What cannot be tried safely even there is only read, and the report says so.

   Leave out your reasons for how the work was made, and any judgement of yours that it is fine.
4. **Ask the reviewer to try the result, not only to read it.** It runs the work in the sandbox or in a copy, with inputs of its own; for a document it opens the sources. For each criterion it tries to prove that the criterion is not met. Green tests alone are not evidence.
5. **Ask for a short report that someone who has not read the work can act on**:
   - the verdict in one line: accept, accept after fixes, or do not accept;
   - each criterion: met, not met or not checked, with the evidence;
   - the findings, worst first, each with how to reproduce it;
   - each wrong sentence of the description, with the right words;
   - what was not checked;
   - any limit it broke.
6. **Start one reviewer, never a panel.** When the work is too large for one review, tell the user so and name the part that was not looked at.
7. **Confirm each finding yourself before you fix it**: a report is a claim. Reproduce it, then fix it, with a test that failed first where tests exist. Send the same reviewer only the difference to check again; where it cannot be resumed, start a new one with the first brief, the findings and the difference. Show the user every finding you reject, with the reason. Run at most two rounds; whatever is still open after the second goes to the user.
8. **Leave the acceptance to the user.** Never merge, publish, send or spend because the verdict was "accept", unless the user has said otherwise. This skill never accepts the work itself.
9. **Record the review once at the end**, all rounds together, with the description the reviewer was started with as `--job`, and `--found 0` when it found nothing:
   ```bash
   pal cli helpers record --role reviewer --job "<description>" --result <kept|redone|dropped> --found <n> --serious <n>
   ```
   `kept` is a review you could use, `redone` one a second reviewer had to repeat, `dropped` one you could not use. Count only findings you confirmed. When the kill criterion at the end of `pal cli helpers report` is met, tell the user that checkers, reviewers among them, have stopped finding things.
10. **Without subagents**: reread the goal and the criteria, then check the result against them in a fresh reading, and report in the same form. Record nothing, and tell the user that the review was not independent.

## Output format

Before the review, one line: `Fresh review: <what is reviewed>, about <minutes> minutes and <tokens> tokens`.

After it, on top of the request to accept:

- **Verdict**: accept, accept after fixes, or do not accept, as it stands after the last round.
- **Criteria**: each one met, not met or not checked, with its evidence; derived ones marked as derived.
- **Found and fixed**: the findings, worst first, and what you changed for each.
- **Still open**: findings you rejected, with the reason, and findings not fixed after two rounds.
- **Not checked**: what the reviewer did not look at, and any limit it broke.
- **Yours to decide**: what only the user can accept.

## When to use

- The user asks for a fresh review, an independent review, or whether finished work is ready to accept.
- At PAL's proactive level (the session's Scope rules say "Own the goal"): run it unasked before you ask the user to accept larger work.
- At the reactive level: run it only when asked; for larger work, offer it in one line.

Work is larger when the user could not check it in a few minutes of reading, or when a mistake in it would be costly to take back.

## Do NOT use

- A small change that a test or a look would settle.
- A bug hunt through a diff: that is the agent's own code review.
- Deciding whether and how to split a task between helpers: that is `assemble`.
- A security check of a pending change: that is its own review.
- Work that is not finished: review what you are about to ask the user to accept.
