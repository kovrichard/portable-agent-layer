# Skill authoring guide

The canonical rules for authoring a personal PAL skill. Both the `create-skill`
dispatcher and the delegated `skill-author` subagent follow this file, so it is
the single source of truth for skill quality.

## What makes a good skill

1. **Pointed at the assistant, not the user.** A skill is *instructions you (the assistant) follow*. Write in second person addressing yourself ("read X", "run Y", "output Z"). Prescriptive verbs, deterministic flow — not a tutorial or marketing blurb.

2. **One skill, one job.** A skill describes a single workflow. If it needs branches like "for case A do X, for case B do Y," it is two skills.

3. **Concise and concrete.** Assume the model is already smart — only add what it doesn't already know. Every step has a verb and an object; no "as needed" or "appropriately." Keep the SKILL.md body well under 500 lines; push long reference material into sibling files linked one level deep.

4. **Self-contained and portable.** Everything the skill needs lives inside its own folder — `SKILL.md` plus a `tools/` subdir for scripts and any reference files — so it travels intact on export/import. Don't reach into sibling skills or reference files outside the folder. Prefer `$HOME`/`~` or an env var over a hardcoded absolute path like `/Users/you/…` so the skill still works on another machine; `pal cli skill doctor` warns (never errors) on machine-specific absolute paths; `pal cli skill doctor --all` lints every installed skill at once, one line each.

   Run a skill's own tools with `pal cli skill run <name> <tool> [args]`, where `<tool>` is the filename without `.ts`. Never call `bun` on a tilde path to the script: no Windows shell expands `~` in a command, so bun looks for a file named `~` in the current folder.

5. **Checks itself.** Every personal skill ends with the `## Self-check` section from the anatomy below, copied as written with `<name>` filled in. It keeps a dated list of what broke and the proposed fix; only fixes the user approves are applied to the skill.

A personal skill **may** contain this user's own context — their paths, project names, preferences, conventions. That is the point of a personal skill; portability (rule 4) is a preference, not a hard rule — a deliberate machine-specific mount is fine.

## Skill anatomy

```markdown
---
name: <slug>                           # the slash-command name; lowercase-kebab
description: <what it does + WHEN to invoke>   # the dispatcher matches on this
argument-hint: <args>                  # optional; how the user passes input
metadata:                              # free-form map; the only key Anthropic's
  triggers:                            # spec reserves for third-party tooling
    - "<skill-name>"                   # always first
    - "<skill name>"                   # always second, hyphens as spaces
    - "<word or phrase a prompt would contain>"
---

## Overview / Workflow

Numbered, concrete steps the assistant follows on invocation.

## Output format

Exactly what the assistant returns — structure if it will be parsed, tone if a human reads it.

## When to use / Do NOT use

Two short lists; the "do not" list disambiguates this skill from neighbours.

## Self-check

`~/.pal/skills/<name>/improvements.md` is a dated list, newest last, one entry per line:
`- 2026-11-23 [proposed] step 3: what broke; tried X (failed), Y (worked); change: <the edit to this SKILL.md>`

1. After the run, if a step failed, a command or tool behaved differently than written, an instruction was outdated, or you needed a workaround, append one `[proposed]` entry. Skip it if a `[proposed]` or `[denied]` entry already covers the same problem.
2. Tell the user every entry you added this run and ask which to approve.
3. For each approved entry, apply its change to this SKILL.md and mark it `[applied YYYY-MM-DD]`; mark a refused one `[denied YYYY-MM-DD]`. Never apply a `[proposed]` entry.
```

The `description` should state **both what the skill does and when to invoke it**, in third person, with the trigger terms a model would match on. A vague description ("helps with documents") will not trigger reliably.

`metadata.triggers` lists the literal words and phrases a prompt would contain when the user wants this skill. They are indexed into `skill-index.json`, and the prompt-submit hook injects a "Potential matching skills" hint whenever one appears in a prompt — a second chance for the skill to be noticed when the description alone didn't fire. Write 4-8: mostly multi-word phrases (they score higher than single words), plus a distinctive term or two, and nothing so common it fires on unrelated prompts. Only `name`, `description`, `license`, `allowed-tools`, `metadata`, and `compatibility` are valid frontmatter keys, so triggers live under `metadata`, never at the top level.

The first two triggers are fixed: the skill's own name, then its de-hyphenated form — `"create-pdf"` then `"create pdf"` — because a user types it both ways. A single-word name has only the one form, so it needs just itself. The doctor warns when they are missing or out of order.

A trigger written `/pattern/flags` is a regular expression instead of a phrase, for when a phrase is too loose: a word boundary, or two words that must both appear. It is tested against the raw prompt, so case and punctuation count unless you add the `i` flag.

```yaml
metadata:
  triggers:
    - deploy
    - /\bdeploy\b.*\bprod(uction)?\b/i
```

- Write it as a block item (`- /…/`), unquoted or in single quotes; double quotes turn `\b` into a backspace, and the inline `[a, b]` form splits on commas.
- Flags: any of `i`, `m`, `s`, `u`. The pattern is at most 200 characters, and only the prompt's first 2000 characters are tested.
- A group may not repeat with `*`, `+` or `{n,m}` (`(ab)+`): that can hang the prompt hook. Repeat single characters or classes instead.
- A trigger that breaks these rules or does not compile is skipped and logged; the skill's other triggers keep working, and the doctor warns.
- Regex triggers run in shadow: a hit is logged, but no hint is shown until a backtest proves it helps. `pal cli skill backtest` replays your past prompts through every regex trigger, and `--trigger <skill>=/pattern/flags` tries one before you add it.

## Hand-checks the doctor can't judge

- **Trigger clarity** — could a model decide *not* to invoke this from the description alone? If so, tighten it.
- **Step concreteness** — every step has a verb and an object.
- **Output specification** — the caller knows what they get back.
- **Scope discipline** — one skill, one job.
- **Self-check** — the `## Self-check` section is present, names this skill's own folder, and is unchanged from the anatomy otherwise.
