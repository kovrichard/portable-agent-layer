import type { LoggedEvent } from "../../../bronze/events";
import type { SkillIndex } from "../../../context/skill-match";
import {
  SKILL_ORIGINS,
  type SkillOrigin,
  skillOriginOf,
} from "../../../context/skill-origin";
import { dayOf, numberOf, ofType, type Tally, tally } from "./year";

export interface SkillsNeverUsed {
  names: string[];
  installed: number;
  since: string;
}

export interface SkillGroup {
  origin: SkillOrigin;
  used: Tally[];
  neverUsed: SkillsNeverUsed | null;
}

export interface WrappedPal {
  skillsUsed: Tally[];
  skillsNeverUsed: SkillsNeverUsed | null;
  skillGroups: SkillGroup[];
  promisesOnTime: number | null;
  promisesKept: number;
}

const skillOf = (call: LoggedEvent) => String(call.skill);

/** Only as far back as tool calls were logged, and only when the installed skills are known. */
function neverUsed(
  calls: LoggedEvent[],
  used: Tally[],
  index: SkillIndex | null
): SkillsNeverUsed | null {
  const [first] = [...calls].sort((a, b) => a.ts.localeCompare(b.ts));
  if (index === null || first === undefined) return null;
  const installed = Object.keys(index.skills).sort();
  const names = installed.filter((name) => !used.some((u) => u.name === name));

  return { names, installed: installed.length, since: dayOf(first) };
}

function neverUsedOfOrigin(
  never: SkillsNeverUsed | null,
  installedOfOrigin: number,
  isOfOrigin: (name: string) => boolean
): SkillsNeverUsed | null {
  if (never === null || installedOfOrigin === 0) return null;

  return {
    ...never,
    names: never.names.filter(isOfOrigin),
    installed: installedOfOrigin,
  };
}

/** Groups with nothing installed and nothing used are left out. */
function skillGroups(
  used: Tally[],
  never: SkillsNeverUsed | null,
  index: SkillIndex | null,
  shipped: ReadonlySet<string>
): SkillGroup[] {
  const installed = new Set(Object.keys(index?.skills ?? {}));
  const originOf = (name: string) => skillOriginOf(name, installed, shipped);

  return SKILL_ORIGINS.map((origin) => {
    const isOfOrigin = (name: string) => originOf(name) === origin;
    const installedOfOrigin = [...installed].filter(isOfOrigin).length;

    return {
      origin,
      used: used.filter((t) => isOfOrigin(t.name)),
      neverUsed: neverUsedOfOrigin(never, installedOfOrigin, isOfOrigin),
    };
  }).filter((group) => group.used.length > 0 || group.neverUsed !== null);
}

/** A promise kept by its due time; one closed any other way never counts. */
function promisesKeptOnTime(events: LoggedEvent[]) {
  const kept = ofType(events, "promise").filter(
    (p) => p.change === "done" && numberOf(p.lateSec) !== null
  );
  const onTime = kept.filter((p) => Number(p.lateSec) <= 0).length;

  return { promisesOnTime: kept.length === 0 ? null : onTime, promisesKept: kept.length };
}

export function wrappedPal(
  events: LoggedEvent[],
  index: SkillIndex | null,
  shipped: ReadonlySet<string> = new Set()
): WrappedPal {
  const calls = ofType(events, "tool_call");
  const used = tally(
    calls.filter((c) => typeof c.skill === "string"),
    skillOf
  );
  const never = neverUsed(calls, used, index);

  return {
    skillsUsed: used,
    skillsNeverUsed: never,
    skillGroups: skillGroups(used, never, index, shipped),
    ...promisesKeptOnTime(events),
  };
}
