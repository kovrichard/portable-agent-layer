/**
 * How much the agent does without being asked, set per project. These rules are
 * told to each session instead of living in STEERING_RULES.md, which is one file
 * for every project: a session hears its own mode's rules and never the other's.
 */

import { DEFAULT_MODE, isMode, type Mode } from "../core/modes";
import { sessionDir } from "../core/session-dir";
import { type PalSettingsData, raw } from "../core/settings";
import { UNASKED_HEADING } from "../core/unasked-section";
import type { SteeringWording } from "../opinions/steering";
import { scopeOf } from "../progress/progress-tree";

/** What an agent can do that git or PAL cannot fully undo, or that the user would otherwise settle. */
type Power = "push" | "decide" | "merge" | "release" | "delete" | "spend";

/**
 * 2027-01-01: no power acts yet. Each opens after 30 logged requests with at least
 * 90% yes, one release at a time; until then its level asks, as proactive does.
 */
const OPEN_POWERS: readonly Power[] = [];

interface ModeRules {
  /** What the level adds, in the words the user chooses it by. */
  does: string;
  grants: readonly Power[];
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

const PROACTIVE: ModeRules = {
  does: "Also does local work that serves the goal, when it can be fully undone.",
  grants: [],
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
};

const RULES: Record<Mode, ModeRules> = {
  reactive: {
    does: "Does what you asked and offers the rest.",
    grants: [],
    scope: REACTIVE_SCOPE,
    selfChecks: {},
    actsUnasked: false,
    runPicksTasks: false,
    runPassesFloor: false,
  },
  proactive: PROACTIVE,
  delivering: {
    ...PROACTIVE,
    does: "Also pushes its own branches, opens pull requests and settles open questions.",
    grants: ["push", "decide"],
  },
  autonomous: {
    ...PROACTIVE,
    does: "Also merges, releases, deletes and spends, within the limits you set.",
    grants: ["push", "decide", "merge", "release", "delete", "spend"],
  },
};

export const whatItDoes = (mode: Mode): string => RULES[mode].does;

/** Whether the level's own powers are still closed, so it works like proactive for now. */
export const waitsForPowers = (mode: Mode): boolean =>
  RULES[mode].grants.some((power) => !OPEN_POWERS.includes(power));

/** The project's own mode, else the machine's default, else reactive; null asks for the default. */
export function modeIn(settings: PalSettingsData, project: string | null): Mode {
  const { default: machine, projects } = settings.mode ?? {};
  const chosen = (project === null ? undefined : projects?.[project]) ?? machine;

  return isMode(chosen) ? chosen : DEFAULT_MODE;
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
