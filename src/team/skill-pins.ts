/**
 * A member's local hold on one version of a team skill: pin a version, roll
 * back to the one before, and compare two versions, all read from team bronze.
 */

import { type Choices, runnable, wantedVersion } from "./skill-choices";
import { type SkillVersion, type TeamSkill, TeamSkillError } from "./team-skills";

function versionIn(skill: TeamSkill, version: number): SkillVersion {
  const found = skill.history.find((v) => v.version === version);
  if (!found)
    throw new TeamSkillError(
      `${skill.latest.name} has no v${version}; see team skill history`
    );

  return found;
}

/** The version to pin: the one asked for, else the one running now; its code must be approved. */
export function pinTarget(
  key: string,
  skill: TeamSkill,
  choices: Choices,
  version?: number
): SkillVersion {
  const running = wantedVersion(key, skill, choices).version;
  const target = version === undefined ? running : versionIn(skill, version);
  if (!target) throw new TeamSkillError(`${skill.latest.name} is not running here`);

  if (!runnable(key, target, choices))
    throw new TeamSkillError(
      `${skill.latest.name} v${target.version} holds code you have not approved`
    );

  return target;
}

/** The newest version older than the running one whose code this member may run. */
export function rollbackTarget(
  key: string,
  skill: TeamSkill,
  choices: Choices
): SkillVersion {
  const running = wantedVersion(key, skill, choices).version;
  const older = skill.history.findLast(
    (v) => running && v.version < running.version && runnable(key, v, choices)
  );
  if (!older)
    throw new TeamSkillError(`${skill.latest.name} has no older version to roll back to`);

  return older;
}

export function versionPair(skill: TeamSkill, from: number, to: number) {
  return [versionIn(skill, from), versionIn(skill, to)] as const;
}
