/**
 * How much the agent does without being asked, set per project. These rules are
 * told to each session instead of living in STEERING_RULES.md, which is one file
 * for every project: a session hears its own mode's rules and never the other's.
 */

import { sessionDir } from "../core/session-dir";
import { type Mode, type PalSettingsData, raw } from "../core/settings";
import { UNASKED_HEADING } from "../core/unasked-section";
import type { SteeringWording } from "../opinions/steering";
import { scopeOf } from "../progress/progress-tree";

interface ModeRules {
  scope: string;
  selfChecks: SteeringWording;
  actsUnasked: boolean;
  /** Whether an unattended run that finished its list goes on with tasks it picks itself. */
  runPicksTasks: boolean;
  /** Whether a minimum run goes on after its floor while a score is under its target. */
  runPassesFloor: boolean;
}

const REACTIVE_SCOPE = `## Scope

**Minimal scope.** Change only what was asked: no bonus features, no unsolicited additions.

**Cleanup on touch.** When editing a file, flag dead code or needless complexity in it and offer to clean it up; don't refactor silently.`;

const PROACTIVE_SCOPE = `## Scope

**Own the goal.** Work for the goal behind the request, not only its words. Before you start, name at least three useful actions the request does not mention, each with what it gains and how it is undone.

**Do what serves the goal.** When git or PAL can fully undo it, do it without asking: give it its own commit and list it in your reply under "${UNASKED_HEADING}". This is the user's standing go-ahead for those commits.

**Save what goes beyond it.** Write it down as an idea; don't build it.

**Ask before what can't be taken back.** Anything that cannot be undone, leaves this machine or costs money waits for the user's yes.

**Finish.** Stop when the goal is met and a last look finds nothing worth doing, or when only the user can unblock you. Say which.`;

const RULES: Record<Mode, ModeRules> = {
  reactive: {
    scope: REACTIVE_SCOPE,
    selfChecks: {},
    actsUnasked: false,
    runPicksTasks: false,
    runPassesFloor: false,
  },
  proactive: {
    scope: PROACTIVE_SCOPE,
    actsUnasked: true,
    runPicksTasks: true,
    runPassesFloor: true,
    selfChecks: {
      debugging:
        "Debugging something? If so, reproduce the failure before fixing and change one thing at a time — then look for the same cause elsewhere and fix that too, in its own commit.",
      refactor:
        "Refactoring or cleaning up? If so, prefer first-principles simplification over adding new layers, and make each step its own commit so one revert undoes it.",
      planning:
        "Planning or designing something? Cover what the goal needs, not only what the request names. If you were asked for a plan, present it and wait; otherwise carry on with whatever can be fully undone.",
      committing:
        "About to commit, push, or open a PR? Commit each step that can be undone on its own; push or open a PR only when it was asked, because that leaves this machine.",
    },
  },
};

const isMode = (value: unknown): value is Mode =>
  typeof value === "string" && Object.hasOwn(RULES, value);

/** The project's own mode, else the machine's default, else reactive. */
function modeIn(settings: PalSettingsData, project: string): Mode {
  const { default: machine, projects } = settings.mode ?? {};
  const chosen = projects?.[project] ?? machine;

  return isMode(chosen) ? chosen : "reactive";
}

export const modeFor = (cwd: string = sessionDir()): Mode => modeIn(raw(), scopeOf(cwd));

export const actsUnasked = (settings: PalSettingsData, project: string): boolean =>
  RULES[modeIn(settings, project)].actsUnasked;

export const scopeRules = (cwd?: string): string => RULES[modeFor(cwd)].scope;

export const selfCheckWording = (cwd?: string): SteeringWording =>
  RULES[modeFor(cwd)].selfChecks;

export const runPicksTasks = (cwd?: string): boolean => RULES[modeFor(cwd)].runPicksTasks;

export const runPassesFloor = (cwd?: string): boolean =>
  RULES[modeFor(cwd)].runPassesFloor;
