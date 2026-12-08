/**
 * Puts team skills and subagents where every agent finds them. A skill's files
 * land in ~/.pal/team/<team>/skills/<name>/, linked as ~/.pal/skills/<name>
 * and from there into each agent; personal sync skips links, so team content
 * never enters the personal store. A subagent's merged source lands in
 * ~/.pal/team/<team>/agents/<name>.md and is rendered into each agent from the
 * approved version only; a render that no longer matches it is written again.
 */

import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, resolve, sep } from "node:path";
import { palHome, stateDir } from "../core/paths";
import { type Choices, type SkillState, wantedVersion } from "../team/skill-choices";
import { type AskJudge, judgeNewVersions } from "../team/skill-judge";
import {
  filesHash,
  readSkillFolder,
  type SkillFiles,
  type SkillKind,
  type SkillVersion,
  type TeamSkill,
} from "../team/team-skills";
import {
  installSubagentText,
  listPersonalSubagents,
  removeSubagentRenders,
  subagentRendersMatch,
} from "./personal-subagents";
import { linkPersonalSkill, palSkillsDir, unlinkSkillFromAgents } from "./skills";
import { ensureSymlink } from "./symlink";

export interface SkillRow {
  key: string;
  kind: SkillKind;
  name: string;
  state: SkillState | "clash" | "refused";
  version: number | null;
  latest: number;
  required: boolean;
  note?: string;
}

type Installed = Record<string, string>;

const teamSkillDir = (team: string, name: string) =>
  resolve(palHome(), "team", team, "skills", name);
const teamAgentFile = (team: string, name: string) =>
  resolve(palHome(), "team", team, "agents", `${name}.md`);
const installedFile = (team: string) =>
  resolve(stateDir(), "team", team, "installed.json");

function readInstalled(team: string): Installed {
  try {
    return JSON.parse(readFileSync(installedFile(team), "utf-8")) as Installed;
  } catch {
    return {};
  }
}

function saveInstalled(team: string, installed: Installed): void {
  mkdirSync(dirname(installedFile(team)), { recursive: true });
  writeFileSync(installedFile(team), JSON.stringify(installed, null, 2));
}

function pointsAt(link: string, target: string): boolean {
  try {
    return (
      lstatSync(link).isSymbolicLink() &&
      resolve(dirname(link), readlinkSync(link)) === target
    );
  } catch {
    return false;
  }
}

const occupied = (path: string) => {
  try {
    lstatSync(path);

    return true;
  } catch {
    return false;
  }
};

function clashOf(team: string, kind: SkillKind, name: string): string | null {
  if (kind === "agent")
    return listPersonalSubagents().includes(name)
      ? `a personal subagent named ${name} exists`
      : null;

  const link = resolve(palSkillsDir(), name);

  return occupied(link) && !pointsAt(link, teamSkillDir(team, name))
    ? `a personal or shipped skill named ${name} exists`
    : null;
}

/** Each file's place inside the skill folder; a path that would leave it refuses the version. */
function placesOf(dir: string, v: SkillVersion): [string, string][] {
  return Object.entries(v.files).map(([path, text]) => {
    const file = resolve(dir, path);
    if (isAbsolute(path) || path.includes("\\") || !file.startsWith(dir + sep))
      throw new Error(`${path} would be written outside the skill folder`);

    return [file, text];
  });
}

const agentSource = (v: SkillVersion) => v.files[`${v.name}.md`] ?? "";

/** True when what this machine runs is no longer what the approved version renders to. */
function drifted(v: SkillVersion): boolean {
  return v.kind === "agent" && !subagentRendersMatch(v.name, agentSource(v));
}

function installVersion(team: string, v: SkillVersion): void {
  if (v.kind === "agent") {
    const source = teamAgentFile(team, v.name);
    mkdirSync(dirname(source), { recursive: true });
    writeFileSync(source, agentSource(v));
    installSubagentText(v.name, agentSource(v));

    return;
  }

  const dir = teamSkillDir(team, v.name);
  const places = placesOf(dir, v);
  rmSync(dir, { recursive: true, force: true });

  for (const [file, text] of places) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }

  mkdirSync(palSkillsDir(), { recursive: true });
  ensureSymlink(
    resolve(palSkillsDir(), v.name),
    dir,
    process.platform === "win32" ? "junction" : "dir"
  );
  linkPersonalSkill(v.name);
}

function removeVersion(team: string, kind: SkillKind, name: string): void {
  if (kind === "agent") {
    if (!listPersonalSubagents().includes(name)) removeSubagentRenders(name);
    rmSync(teamAgentFile(team, name), { force: true });

    return;
  }

  const link = resolve(palSkillsDir(), name);
  if (!pointsAt(link, teamSkillDir(team, name))) return;

  unlinkSkillFromAgents(name);
  unlinkSync(link);
  rmSync(teamSkillDir(team, name), { recursive: true, force: true });
}

/** The member's own skill or subagent under this name, or null when there is none; a shipped skill is not theirs. */
function personalFiles(kind: SkillKind, name: string): SkillFiles | null {
  try {
    if (kind === "agent") {
      const file = resolve(palHome(), "agents", `${name}.md`);

      return { [`${name}.md`]: readFileSync(file, "utf-8") };
    }

    const dir = resolve(palSkillsDir(), name);

    return lstatSync(dir).isDirectory() ? readSkillFolder(dir) : null;
  } catch {
    return null;
  }
}

/** Makes sure every agent finds the member's own copy, as the team version would have been. */
function linkOwnCopy(v: SkillVersion): void {
  if (v.kind === "skill") {
    linkPersonalSkill(v.name);

    return;
  }

  if (drifted(v)) installSubagentText(v.name, agentSource(v));
}

/** A name taken here: by the member's own identical copy (often the one they published), or by something else. */
function takenRow(
  row: SkillRow,
  wanted: SkillVersion,
  clash: string,
  act: boolean
): SkillRow {
  const mine = personalFiles(row.kind, row.name);
  if (!mine) return { ...row, state: "clash", note: clash };

  if (filesHash(mine) === wanted.hash) {
    if (act) linkOwnCopy(wanted);

    return { ...row, state: "installed", note: "your own copy" };
  }

  return {
    ...row,
    state: "clash",
    note: `your personal ${row.name} differs from v${wanted.version}: publish it to share your changes, or rename it`,
  };
}

function settle(
  team: string,
  row: SkillRow,
  wanted: SkillVersion | null,
  installed: Installed,
  act: boolean
): SkillRow {
  if (!wanted) {
    if (act && installed[row.key]) removeVersion(team, row.kind, row.name);
    delete installed[row.key];

    return row;
  }

  const clash = clashOf(team, row.kind, row.name);
  if (clash) return takenRow(row, wanted, clash, act);

  if (act && (installed[row.key] !== wanted.hash || drifted(wanted)))
    installVersion(team, wanted);
  installed[row.key] = wanted.hash;

  return row;
}

/** Where each team skill stands on this machine, as applyTeamSkills would leave it, changing nothing. */
export const teamSkillRows = (
  team: string,
  skills: Map<string, TeamSkill>,
  choices: Choices
) => applyTeamSkills(team, skills, choices, false);

/** Brings this machine in line with the team skills and this member's choices; one row per skill. */
export function applyTeamSkills(
  team: string,
  skills: Map<string, TeamSkill>,
  choices: Choices,
  act = true
): SkillRow[] {
  const installed = readInstalled(team);
  const rows = [...skills.entries()].map(([key, skill]) => {
    const wanted = wantedVersion(key, skill, choices);
    const { kind, name, version: latest, required } = skill.latest;
    const row: SkillRow = {
      key,
      kind,
      name,
      state: wanted.state,
      version: wanted.version?.version ?? null,
      latest,
      required,
    };

    try {
      return settle(team, row, wanted.version, installed, act);
    } catch (err) {
      return { ...row, state: "refused" as const, note: (err as Error).message };
    }
  });

  if (act) saveInstalled(team, installed);

  return rows;
}

/** Judges what is new, in shadow, then installs what this member should have. */
export async function refreshTeamSkills(
  team: string,
  skills: Map<string, TeamSkill>,
  choices: Choices,
  ask: AskJudge
): Promise<SkillRow[]> {
  await judgeNewVersions(team, skills, ask);

  return applyTeamSkills(team, skills, choices);
}
