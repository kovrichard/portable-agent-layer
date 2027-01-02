---
name: assemble
license: MIT
description: "Decides whether a task needs subagents, briefs them, and has their work checked independently. Use when a large task splits or a mistake would be costly."
argument-hint: <task>
metadata:
  source: portable-agent-layer
  triggers:
    - "assemble"
    - "assemble a team"
    - "subagents assemble"
    - "use subagents for this"
    - "use a few subagents"
    - "split this between subagents"
    - "have another agent check this"
---

# Assemble

Decide whether $ARGUMENTS needs helpers (subagents), give each a role and a brief, have the work checked by one who did not do it, and answer for the result yourself. The default is no helpers.

## Workflow

1. **Decide whether helpers pay.** Work alone unless one of these holds:
   - **Split**: the work divides into parts that do not need each other's results and do not change the same files.
   - **Fresh eyes**: a mistake would be costly, and no test or build would show the one that matters. Green tests show only what they test.
   - **Flood**: reading the material would fill the main conversation.

   Tell the user in one line which one holds. When none holds, work alone and say nothing about helpers. When the user asked for helpers and none holds, say so in one line and start the fewest that do what they asked for: it is their decision.
2. **Read the record** before choosing roles: `pal cli helpers report`. Reuse a role that was kept and found things; drop one whose work was mostly redone or thrown away, or change its brief. The kill criterion at its end is about checkers alone: when it is met, tell the user that checkers have stopped finding things. It says nothing about helpers that do parts of the work.
3. **Derive the roles from the task**, never from a fixed list, and name each in one word. Start with a checker for every result whose mistake would matter. Add a helper for a part only when the work splits or floods: when you can do the work yourself, a checker alone is a whole team.
   - *Code* (moving a database to a new layout): you write the move; one checker gets the goal and the branch, and tries to make the move lose or change a row in a copy of the data.
   - *A text that goes out* (a press release): you write it; one checker compares every name, number and claim with its source.
   - *Research* (which of three offers fits, from the documents at hand): one reader per offer, each returning claims with the page they stand on; one checker opens those pages for the claims the recommendation rests on.
4. **Write each brief so the helper can work from it alone.** It sees nothing of the conversation and inherits no limit. Put in every brief:
   - the goal and why it matters;
   - where to look, and what has already been ruled out;
   - what it may change and what it must not touch;
   - every other rule and limit the user gave you that could apply to its part, in their words;
   - that it leaves to you whatever needs the user's approval: pushing, publishing, sending, deleting what cannot be restored, spending money. It reports what is ready, and you ask the user;
   - the limits of the machine and the money: memory, heavy processes, paid services, time;
   - the check that says it is done;
   - the form and length of its report.
5. **Run the helpers inside the limits.**
   - Start at most two at once, unless the machine and the user's limits allow more.
   - Allow one heavy process at a time across all of them (a full test suite, a build, a large download), and name in the briefs who may run it.
   - Give each helper that changes files its own worktree or copy.
   - Set an alarm in case one hangs: a background timer (a `sleep` of the time you expect, run as a background command). When it rings, look at every helper that has not reported.
   - Never do a helper's work in parallel yourself: take a different part, or wait.
6. **Have each result that matters checked by one who did not do the work.**
   - Give the checker the goal and the result, not the builder's reasons, and ask it to prove the result wrong.
   - Show that the check can fail: plant an error in a copy, never in the work itself, and have the same checker look at that copy first, then at the work, without knowing that an error was planted. Whoever plants the error is not the one who looks for it. A check that misses it proves nothing.
   - When two versions are compared, hide from the checker which is which.
   - Send the findings back to the same builder, which still knows the work, and have the checker check only the difference. Where the builder cannot be resumed, start a new helper with its brief, its result and the findings.
   - To have finished work reviewed against its goal before the user accepts it, use `fresh-review`.
7. **Accept nothing unread.** Join the parts yourself, and check the whole once more: parts that are right alone can disagree. Read the result yourself, run the decisive check yourself, and treat every report as a claim. Where there is no decisive check, read the parts the conclusion rests on against their source. Before a text goes out, ask the user about the quotes and facts only they know. You answer for the result.
8. **Record each helper once, when its work is over**, re-checks included, with the total of all rounds. Use the description it was started with as `--job`; give each its own, so the report can find its tokens:
   ```bash
   pal cli helpers record --role <word> --job "<description>" --result <kept|redone|dropped>
   pal cli helpers record --role <word> --job "<description>" --result <kept|redone|dropped> --found <n> --serious <n>
   ```
   Use the second form for every checker, with `--found 0` when it found nothing in any round, and for nobody else: `--found` is what marks a checker. Count only real findings, not the planted error.
9. **Without subagents**, when the agent has none or a running mode refuses them: do the parts one after another, then reread the goal and check the result against it in a fresh reading. Record nothing, and tell the user that the check was not independent.

## Output format

Before the work, one line: `Helpers: <split|fresh eyes|flood|asked for>, <roles>`. Nothing when you work alone.

After the work, two or three lines on top of the result itself:

- **Who did what**: each role and its part, yours included, and whether its work was kept, redone or dropped.
- **What the checker found**: the findings, which were serious, and what was fixed; or "nothing", with the planted error it did catch.
- **Not checked independently**: any part no second reader saw, and why.

## When to use

- The user asks to assemble a team, to use subagents, or to have another agent check something.
- A large task splits into independent parts: several modules, several chapters, several candidates to compare from documents at hand.
- A result is costly to get wrong and its tests could be green all the same: a data move, a recommendation someone will act on, a text that goes out.

## Do NOT use

- A small fix, or any task where a test or a build would show the mistake that matters: work alone.
- Research across many web sources: that is `deep-research`.
- A plain search for files or text: that is `scout`.
- Work while the user is away: that is `unattended`, which sets how many subagents may run.
- Shared team memory: that is `pal cli team`, not this skill.
