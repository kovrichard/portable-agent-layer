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
    - "who should work on this"
    - "split this between subagents"
    - "have someone check this"
---

# Assemble

Decide whether $ARGUMENTS needs helpers (subagents), give each a role and a brief, have the work checked by one who did not do it, and answer for the result yourself. The default is no helpers.

## Workflow

1. **Decide whether helpers pay.** Work alone unless one of these holds:
   - **Split**: the work divides into parts that do not need each other's results and do not change the same files.
   - **Fresh eyes**: a mistake would be costly and no tool can show it.
   - **Flood**: reading the material would fill the main conversation.

   Tell the user in one line which one holds. When none holds, work alone and say nothing about helpers.
2. **Read the record** before choosing roles: `pal cli helpers report`. Reuse a role that was kept and found things; drop one whose work was mostly redone or thrown away, or change its brief.
3. **Derive the roles from the task**, never from a fixed list: one role per independent part, plus a checker for every result whose mistake would matter. Name each role in one word.
   - *Code* (an undo for an import command): one builder; one checker who gets the spec and the branch and tries to make the undo lose data.
   - *Research* (which of three libraries fits): one reader per library, each returning claims with sources; one checker who opens the sources of the claims the conclusion rests on.
   - *Writing* (an upgrade guide): one writer; one checker who follows the guide step by step on a clean copy and lists where it breaks.
4. **Write each brief so the helper can work from it alone.** It sees nothing of the conversation and inherits no limit. Put in every brief:
   - the goal and why it matters;
   - where to look, and what has already been ruled out;
   - what it may change and what it must not touch;
   - the limits of the machine and the money: memory, heavy processes, paid services, time;
   - the check that says it is done;
   - the form and length of its report.
5. **Run the helpers inside the limits.**
   - Start at most two at once, unless the machine and the user's limits allow more.
   - Allow one heavy process at a time across all of them (a full test suite, a build, a large download), and name in the briefs who may run it.
   - Give each helper that changes files its own worktree or copy.
   - Set a time at which you look at a helper that has not reported, in case it hangs.
   - Never do a helper's work in parallel yourself: take a different part, or wait.
6. **Have each result that matters checked by one who did not do the work.**
   - Give the checker the goal and the result, not the builder's reasons, and ask it to prove the result wrong.
   - Make the check able to fail: have the checker first show that it catches a broken version (a test that fails with the fix reverted, a source check that flags a planted wrong claim, a guide step that is deliberately wrong).
   - When two versions are compared, hide from the checker which is which.
   - Send the findings back to the same builder, which still knows the work, and have the checker check only the difference.
7. **Accept nothing unread.** Read the result yourself, run the decisive check yourself, and treat every report as a claim. A builder's own passing tests do not settle it. You assembled the team, so you answer for the result.
8. **Record each finished helper**, with the description it was started with as `--job`, so the report can find its tokens:
   ```bash
   pal cli helpers record --role <word> --job "<description>" --result <kept|redone|dropped>
   pal cli helpers record --role <word> --job "<description>" --result <kept|redone|dropped> --found <n> --serious <n>
   ```
   Use the second form for every checker, with `--found 0` when it found nothing, and for nobody else: `--found` is what marks a checker. A helper that ran in the background leaves no token count.
9. **Without subagents**, when the agent has none or a running mode refuses them: do the parts one after another, then reread the goal and check the result against it in a fresh reading, with a check shown to fail on a broken version. Record nothing, and tell the user that the check was not independent.

## Output format

Before the work, one line: `Helpers: <split|fresh eyes|flood>, <roles>`. Nothing when you work alone.

After the work, two or three lines on top of the result itself:

- **Who did what**: each role and its part, and whether its work was kept, redone or dropped.
- **What the checker found**: the findings, which were serious, and what was fixed; or "nothing", with the broken version the check was shown to catch.
- **Not checked independently**: any part no second reader saw, and why.

## When to use

- The user asks to assemble a team, to use subagents, or who should work on a task.
- A large task splits into independent parts: several modules, several candidates to compare, several chapters.
- A result is costly to get wrong and no tool can show the mistake: a migration, a recommendation someone will act on, a text that goes out.

## Do NOT use

- A small or single-file task, or one a test or a build can verify: work alone.
- Research across many web sources: that is `deep-research`.
- A plain search for files or text: that is `scout`.
- Work while the user is away: that is `unattended`, which sets how many subagents may run.
- Shared team memory: that is `pal cli team`, not this skill.
