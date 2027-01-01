---
name: rule-review
license: MIT
description: "Records the user's approve or deny for each rule draft PAL wrote from their corrections. Use when asked to review pending rule drafts."
argument-hint: "[list | approve <id> | deny <id>]"
metadata:
  source: portable-agent-layer
  triggers:
    - "rule-review"
    - "rule review"
    - "rule drafts"
    - "pending rules"
    - "review rules"
    - "approve the rule"
    - "deny the rule"
    - "adaptation rules"
---

# Rule review

A rule is "in this situation (when), steer the assistant like this (steering)", backed by evidence from the user's past corrections. PAL drafts one when the user has corrected the same kind of mistake often enough, and waits for the answer before it drafts another; a draft nobody answers lapses after the user has worked on several more days. A draft steers nothing until the user approves it; then it is an opinion and steers every session it applies to. A denied draft stays on record so it is never drafted again, and PAL waits for twice as many corrections before it drafts for that kind again. A draft can only be approved or denied, never edited.

Your job: show the user the draft and record their decision. The decision is the user's alone. Never approve or deny a draft the user has not explicitly decided on.

## Workflow

### 1. List the drafts

When the user asks what rule drafts are waiting, wants to review rules, or invokes the skill without an id, run:

```bash
pal cli rule list
```

Each draft prints as:

```
<id>  [draft]  <situation>
  steering: <steering>
  scope: <everywhere | project <name>>
  kind: <kind of mistake>
  drafted from: <n> of the newest <n> corrections of its kind
  evidence: <line>
  accept: pal cli rule approve <id>
  refuse: pal cli rule deny <id>
```

The last line, `Standing rules per session: …`, is the size of the opinions already approved, not a draft. Pass it on only when a `Warning:` follows it.

- If the output starts with `No drafts waiting.`, tell the user that and stop.
- Otherwise present every draft in the format under "Output format", then ask the user to approve or deny each one. Keep the ids from this listing; they are what a follow-up decision refers to.

When the user asks about rules already decided (approved, denied, history, all rules), run `pal cli rule list --all` instead and present them the same way, showing each rule's status. A rule marked `lapsed` is a draft the user never answered; it no longer waits, but they can still approve or deny it. A rule marked `set-aside` is a draft an earlier version of PAL wrote; it waits for no answer and cannot be approved or denied. A rule with a `trigger` line, and maybe `check` and `proof`, comes from an earlier version too: once approved, it steers only when its trigger matches.

### 2. Resolve which draft the user means

Map the user's decision to exactly one draft id before running anything:

- The user names an id → use that id.
- The user says "approve it", "deny it", "approve", "deny", "yes approve", or "reject" right after you presented exactly one draft → use that draft's id.
- The user says "approve them all" or "deny all" after a listing → one command per listed id, in the order listed.
- The user refers to a draft by its content ("the one about commit messages") and exactly one presented draft matches → use its id.
- Anything else, including several drafts presented with no id named, or a decision given before any listing in this conversation → do not guess. Run step 1 if there is no listing yet, then ask which id the user means.

A bare "yes", "ok", "fine", or "looks good" is not a decision. Ask "approve or deny <id>?" and wait.

### 3. Record the decision

Run the matching command:

```bash
pal cli rule approve <id>
pal cli rule deny <id>
```

Report the CLI's result line verbatim, e.g. `Rule 3f9a1c2e approved, applies everywhere: <situation>`. `approve` also prints the `Standing rules per session: …` line; pass that on only when a `Warning:` follows it. When an opinion with the same words exists, it says `Draft <id> says what an opinion already says, so it adds none.`; report that line too.

If the command exits 1, report its reason verbatim. The reasons are:

- `No rule with id <id>`: run `pal cli rule list` again and show the current ids.
- `Rule <id> was already <approved|denied|retired>`: say the draft was already decided and leave it.
- `Rule <id> was set aside; …`: the draft is from an earlier version of PAL. If the user wants it to steer, offer `pal cli rule add-opinion` with its situation and steering.

### 4. Handle requests to change a draft

Editing a draft is not supported, so never offer it and never rewrite a draft's text yourself. When the user wants a different wording or steering, say so and give the two options: deny the draft, or approve it as is. Then wait for that decision. When only the scope is wrong, the draft can be approved and then moved with `pal cli rule scope <id>`.

## Output format

Present each draft as one compact block, nothing else in between:

```
Draft <id>
  When:     <situation>
  Steer:    <steering>
  Applies:  <everywhere | in project <name> only>
  From:     <n> of the newest <n> <kind> corrections
  Evidence: <evidence line>
            <evidence line>
```

Follow the list with one question, e.g. "Approve or deny each? Reply with the id and your decision." After a single draft, "Approve or deny <id>?" is enough.

After each decision, output the CLI's result line (or error reason) verbatim and nothing more unless the user asked a question.

## When to use

- The user asks what rule drafts are pending, waiting, or need review.
- The user asks to review, approve, or deny an adaptation rule.
- The user says "approve it" or "deny it" right after you presented a draft.
- The user asks which rules have been approved or denied so far.

## Do NOT use

- To change the shipped contextual-steering hints. Those live under the `steering` key in `~/.pal/settings.json`, not in rules.
- To write an opinion by hand, to keep one to a single project, or to end an approved rule or opinion. Those are `pal cli rule add-opinion`, `pal cli rule scope <id>` and `pal cli rule retire <id>`.
- To edit, reword, or merge a draft. Editing is not supported; the only outcomes are approve or deny.
- To approve or deny on the user's behalf because a draft "looks reasonable". Wait for the explicit decision.
