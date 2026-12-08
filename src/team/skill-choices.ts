/**
 * Each member's own say over team skills, kept as personal bronze events so it
 * follows them to every machine: which skills are on or off, and which code
 * they approved. What should be installed is decided here from those events.
 */

import { appendEvent } from "../bronze/events";
import { teamSkillDecisions } from "../silver/team-skill-decisions";
import {
  filesHash,
  type SkillFiles,
  type SkillKind,
  type SkillVersion,
  skillKey,
  type TeamSkill,
} from "./team-skills";

export type SkillState =
  | "installed"
  | "off"
  | "not added"
  | "awaiting approval"
  | "pinned"
  | "withdrawn";

export interface Choices {
  on: Map<string, boolean>;
  approved: Set<string>;
  pinned: Map<string, number>;
}

export interface Wanted {
  state: SkillState;
  version: SkillVersion | null;
}

const isCode = (path: string) => !path.toLowerCase().endsWith(".md");

/** The hash of the files that can run, or "" when a version is text only. */
export function codeHash(files: SkillFiles): string {
  const code = Object.entries(files).filter(([path]) => isCode(path));

  return code.length ? filesHash(Object.fromEntries(code)) : "";
}

export function chooseSkill(team: string, kind: SkillKind, name: string, on: boolean) {
  appendEvent("team_skill_choice", { team, kind, name, on });
}

export function approveCode(team: string, version: SkillVersion): void {
  const { kind, name } = version;
  appendEvent("team_skill_approved", {
    team,
    kind,
    name,
    version: version.version,
    codeHash: codeHash(version.files),
  });
}

/** Holds this member at one version until they unpin (version 0). */
export function pinSkill(team: string, kind: SkillKind, name: string, version: number) {
  appendEvent("team_skill_pin", { team, kind, name, version });
}

export function personalChoices(team: string): Choices {
  const mine = (type: "team_skill_choice" | "team_skill_approved" | "team_skill_pin") =>
    teamSkillDecisions(type, team);
  const keyOf = (e: Record<string, unknown>) =>
    skillKey(e.kind === "agent" ? "agent" : "skill", String(e.name));
  const pins = new Map(mine("team_skill_pin").map((e) => [keyOf(e), Number(e.version)]));

  return {
    on: new Map(mine("team_skill_choice").map((e) => [keyOf(e), e.on === true])),
    approved: new Set(
      mine("team_skill_approved").map((e) => `${keyOf(e)}|${e.codeHash}`)
    ),
    pinned: new Map([...pins].filter(([, version]) => version > 0)),
  };
}

/** True when a version holds no code, or code this member approved. */
export const runnable = (key: string, v: SkillVersion, choices: Choices) => {
  const code = codeHash(v.files);

  return !code || choices.approved.has(`${key}|${code}`);
};

/** What this member should have installed: new code waits for approval while the last approved version stays. */
export function wantedVersion(key: string, skill: TeamSkill, choices: Choices): Wanted {
  if (!skill.live) return { state: "withdrawn", version: null };

  const on = choices.on.get(key) ?? skill.latest.required;
  if (!on) return { state: skill.latest.required ? "off" : "not added", version: null };

  const pin = skill.history.find((v) => v.version === choices.pinned.get(key));
  if (pin && runnable(key, pin, choices)) return { state: "pinned", version: pin };

  if (runnable(key, skill.latest, choices))
    return { state: "installed", version: skill.latest };

  const fallback = skill.history.findLast((v) => runnable(key, v, choices)) ?? null;

  return { state: "awaiting approval", version: fallback };
}
