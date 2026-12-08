/**
 * Team skills and subagents live in team bronze: a version is a
 * `skill_published` event that carries the files as event text, and a
 * withdrawal is a `skill_unpublished` event, never a delete. The silver view
 * replays them, honouring only publishers who could publish at the log entry
 * they name and had not lost that right before writing the event.
 */

import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { statesOf, type TeamLog } from "./log";
import { can, type TeamState } from "./log-rules";
import {
  appendTeamEvent,
  type HeldEvent,
  type TeamEvent,
  teamEvents,
} from "./team-bronze";

export type SkillKind = "skill" | "agent";
export type SkillFiles = Record<string, string>;

export interface SkillVersion {
  kind: SkillKind;
  name: string;
  version: number;
  hash: string;
  required: boolean;
  files: SkillFiles;
  publisher: string;
  ts: string;
}

export interface TeamSkill {
  latest: SkillVersion;
  live: boolean;
  history: SkillVersion[];
}

export interface TeamSkills {
  skills: Map<string, TeamSkill>;
  refused: string[];
}

export interface Publisher {
  home: string;
  log: TeamLog;
  member: string;
}

export class TeamSkillError extends Error {}

const MAX_BYTES = 512 * 1024;
const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;

export const skillKey = (kind: SkillKind, name: string) => `${kind}:${name}`;

/** The command group a member uses for one kind. */
export const kindCommand = (kind: SkillKind) => `pal cli team ${kind}`;

export function filesHash(files: SkillFiles): string {
  const sorted = Object.keys(files)
    .sort()
    .map((path) => [path, files[path]]);

  return new Bun.CryptoHasher("sha256").update(JSON.stringify(sorted)).digest("hex");
}

function walk(root: string, dir: string, files: SkillFiles): void {
  for (const entry of readdirSync(resolve(root, dir))) {
    const path = dir ? `${dir}/${entry}` : entry;
    const stat = lstatSync(resolve(root, path));
    if (stat.isSymbolicLink())
      throw new TeamSkillError(`${path} is a link; publish real files only`);

    if (stat.isDirectory()) walk(root, path, files);
    else files[path] = readFileSync(resolve(root, path), "utf-8");
  }
}

/** A skill folder's files as text; links, binary files and anything over 512 KB are refused. */
export function readSkillFolder(dir: string): SkillFiles {
  const files: SkillFiles = {};
  walk(dir, "", files);
  const binary = Object.keys(files).find((path) => files[path].includes("\0"));
  if (binary)
    throw new TeamSkillError(`${binary} is binary; team skills carry text only`);

  return files;
}

export function requirePublish(who: Publisher): void {
  if (!can(who.log.state, who.member, "publish"))
    throw new TeamSkillError("Your role cannot publish or withdraw team skills");
}

function checkPublishable(who: Publisher, name: string, files: SkillFiles): void {
  if (!NAME.test(name))
    throw new TeamSkillError(`${name}: use lowercase letters, digits and hyphens`);

  requirePublish(who);
  const bytes = Object.values(files).reduce((sum, text) => sum + text.length, 0);
  if (bytes > MAX_BYTES)
    throw new TeamSkillError(`${name} is ${bytes} bytes; the limit is ${MAX_BYTES}`);
}

/** Publishes a new version for every member; credentials refuse it before it is written. */
export function publishSkill(
  who: Publisher,
  kind: SkillKind,
  name: string,
  files: SkillFiles,
  required: boolean
): number {
  checkPublishable(who, name, files);
  const current = teamSkills(who.home, who.log).skills.get(skillKey(kind, name));
  const hash = filesHash(files);
  if (
    current?.live &&
    current.latest.hash === hash &&
    current.latest.required === required
  )
    throw new TeamSkillError(
      `${name} v${current.latest.version} already holds these files`
    );

  const version = (current?.latest.version ?? 0) + 1;
  appendTeamEvent(
    who.home,
    { team: who.log.team, member: who.member },
    "skill_published",
    { kind, name, version, hash, required, logN: who.log.head.n },
    { files }
  );

  return version;
}

/** Withdraws a skill from every member; publishing it again restores it. */
export function unpublishSkill(who: Publisher, kind: SkillKind, name: string): void {
  requirePublish(who);
  const current = teamSkills(who.home, who.log).skills.get(skillKey(kind, name));
  if (!current?.live) throw new TeamSkillError(`The team has no ${kind} named ${name}`);

  appendTeamEvent(
    who.home,
    { team: who.log.team, member: who.member },
    "skill_unpublished",
    { kind, name, version: current.latest.version, logN: who.log.head.n }
  );
}

function versionOf(event: TeamEvent): SkillVersion {
  const f = event.fields;

  return {
    kind: f.kind === "agent" ? "agent" : "skill",
    name: String(f.name),
    version: Number(f.version),
    hash: String(f.hash),
    required: f.required !== false,
    files: (event.content?.files ?? {}) as SkillFiles,
    publisher: event.member,
    ts: event.ts,
  };
}

const leavesFolder = (path: string) =>
  /^([a-z]:)?[\\/]/i.test(path) ||
  path.split(/[\\/]/).some((part) => part === ".." || part === "");

interface PublishLoss {
  n: number;
  member: string;
  lines: Record<string, number>;
}

interface Rights {
  states: TeamState[];
  losses: PublishLoss[];
}

/** Every entry that took the publish right from a member, with the stream lines it let stand. */
function publishLosses(log: TeamLog, states: TeamState[]): PublishLoss[] {
  return states.slice(1).flatMap((after, i) => {
    const before = states[i];
    const body = log.entries[i + 1].body;
    const snapshot = "snapshot" in body ? body.snapshot : undefined;

    return [...before.members.keys()]
      .filter((m) => can(before, m, "publish") && !can(after, m, "publish"))
      .map((member) => ({ n: i + 1, member, lines: snapshot?.[member] ?? {} }));
  });
}

/** A later entry that took the right away, when this event sits past the lines it let stand. */
function lostBefore(
  event: HeldEvent,
  logN: number,
  rights: Rights
): PublishLoss | undefined {
  return rights.losses.find(
    (loss) =>
      loss.member === event.member &&
      loss.n > logN &&
      !(event.line < Number(loss.lines[event.stream]))
  );
}

/** Why a publish or withdrawal does not count, or null when it does. */
function refusalOf(
  event: HeldEvent,
  current: TeamSkill | undefined,
  rights: Rights
): string | null {
  const logN = Number(event.fields.logN);
  const state = Number.isInteger(logN) ? rights.states[logN] : undefined;
  if (!state || !can(state, event.member, "publish"))
    return `${event.member} could not publish at log entry ${event.fields.logN}`;

  const lost = lostBefore(event, logN, rights);
  if (lost)
    return `${event.member} lost the publish right at log entry ${lost.n}, before writing this`;

  const v = versionOf(event);
  if (!NAME.test(v.name)) return `${v.name} is not a skill name`;

  if (event.type === "skill_unpublished")
    return current?.latest.version === v.version
      ? null
      : "withdraws a version that is not the latest";

  if (filesHash(v.files) !== v.hash) return "its files do not match its hash";

  const escaping = Object.keys(v.files).find(leavesFolder);
  if (escaping) return `${escaping} would be written outside the skill folder`;

  return v.version > (current?.latest.version ?? 0) ? null : `v${v.version} is not newer`;
}

function apply(skills: Map<string, TeamSkill>, event: TeamEvent): void {
  const v = versionOf(event);
  const key = skillKey(v.kind, v.name);
  const current = skills.get(key);
  if (event.type === "skill_unpublished" && current) {
    current.live = false;

    return;
  }

  skills.set(key, { latest: v, live: true, history: [...(current?.history ?? []), v] });
}

const SKILL_EVENTS = ["skill_published", "skill_unpublished"];

/** Every team skill and subagent, replayed from team bronze against the membership log. */
export function teamSkills(home: string, log: TeamLog): TeamSkills {
  const skills = new Map<string, TeamSkill>();
  const refused: string[] = [];
  const states = statesOf(log);
  const rights = { states, losses: publishLosses(log, states) };

  for (const event of teamEvents(home, log.team, SKILL_EVENTS)) {
    const current = skills.get(
      skillKey(versionOf(event).kind, String(event.fields.name))
    );
    const why = refusalOf(event, current, rights);
    if (why) refused.push(`${event.fields.name} v${event.fields.version}: ${why}`);
    else apply(skills, event);
  }

  return { skills, refused };
}
