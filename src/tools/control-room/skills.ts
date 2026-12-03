/**
 * The Skills tab: every installed skill and every skill the agent used, how
 * often and how lately, what each costs in context, and how often the prompt
 * matcher's hints for it were taken.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { readSkillIndex, type SkillIndex } from "../../context/skill-match";
import {
  type SkillOrigin,
  shippedSkillNames,
  skillOriginOf,
} from "../../context/skill-origin";
import { palHome } from "../../core/paths";
import { machineNameAt, machineNameHistory } from "../../silver/machines";
import { type SkillHint, skillHintsSince } from "../../silver/skill-hints";
import { type SkillUse, skillUsesSince } from "../../silver/skill-uses";
import { type HintStats, hintStats } from "./skill-hint-stats";

const DAY_MS = 86_400_000;

export const SKILL_WINDOWS = ["30", "90", "all"] as const;
export type SkillWindow = (typeof SKILL_WINDOWS)[number];

export interface SkillRow {
  name: string;
  origin: SkillOrigin;
  installed: boolean;
  uses: number;
  byTool: number;
  bySlash: number;
  sessions: number;
  lastUsed: string | null;
  /** What listing the skill costs every session: its description. */
  listingChars: number | null;
  /** What loading the skill costs: its SKILL.md. */
  bodyChars: number | null;
  hints: HintStats;
}

interface SkillMachine {
  id: string;
  name: string;
}

export interface SkillsPage {
  window: SkillWindow;
  machine: string | null;
  machines: SkillMachine[];
  /** The first use the window holds, so "never used" says since when. */
  since: string | null;
  /** All hints of the window together. */
  hints: HintStats;
  rows: SkillRow[];
}

function bodyChars(name: string): number | null {
  const file = resolve(palHome(), "skills", name, "SKILL.md");

  return existsSync(file) ? readFileSync(file, "utf-8").length : null;
}

/** A slash command counts only when it names a skill, so built-in commands like /clear stay out. */
function skillUses(uses: SkillUse[], installed: ReadonlySet<string>): SkillUse[] {
  const loaded = new Set(uses.filter((u) => u.via === "tool").map((u) => u.skill));

  return uses.filter((u) => installed.has(u.skill) || loaded.has(u.skill));
}

interface Seen {
  uses: SkillUse[];
  hints: SkillHint[];
}

function rowOf(
  name: string,
  { uses: own, hints }: Seen,
  index: SkillIndex | null,
  originOf: (name: string) => SkillOrigin
): SkillRow {
  const listed = index?.skills[name];

  return {
    name,
    origin: originOf(name),
    installed: listed !== undefined,
    uses: own.length,
    byTool: own.filter((u) => u.via === "tool").length,
    bySlash: own.filter((u) => u.via === "slash").length,
    sessions: new Set(own.map((u) => u.session).filter(Boolean)).size,
    lastUsed:
      own
        .map((u) => u.ts)
        .sort()
        .at(-1) ?? null,
    listingChars: listed ? listed.description.length : null,
    bodyChars: listed ? bodyChars(name) : null,
    hints: hintStats(hints),
  };
}

const onMachine = <T extends { machine: string }>(rows: T[], machine: string | null) =>
  machine ? rows.filter((row) => row.machine === machine) : rows;

function machinesIn(uses: SkillUse[], now: Date): SkillMachine[] {
  const names = machineNameHistory();
  const at = now.toISOString();

  return [...new Set(uses.map((u) => u.machine))]
    .filter(Boolean)
    .map((id) => ({ id, name: machineNameAt(names, id, at) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const sinceOf = (window: SkillWindow, now: Date) =>
  window === "all" ? null : new Date(now.getTime() - Number(window) * DAY_MS);

/** Most used first, then most lately used; skills never used close the list by name. */
const byUse = (a: SkillRow, b: SkillRow) =>
  b.uses - a.uses ||
  String(b.lastUsed).localeCompare(String(a.lastUsed)) ||
  a.name.localeCompare(b.name);

export function skillsPage(
  window: SkillWindow,
  machine: string | null,
  now: Date = new Date()
): SkillsPage {
  const index = readSkillIndex();
  const installed = new Set(Object.keys(index?.skills ?? {}));
  const shipped = shippedSkillNames();
  const originOf = (name: string) => skillOriginOf(name, installed, shipped);
  const since = sinceOf(window, now);
  const everywhere = skillUses(skillUsesSince(since), installed);
  const uses = onMachine(everywhere, machine);
  const hints = onMachine(skillHintsSince(since, now), machine);
  const usesOf = Map.groupBy(uses, (u) => u.skill);
  const hintsOf = Map.groupBy(hints, (h) => h.skill);
  const names = new Set([...installed, ...usesOf.keys(), ...hintsOf.keys()]);
  const seen = (name: string): Seen => ({
    uses: usesOf.get(name) ?? [],
    hints: hintsOf.get(name) ?? [],
  });

  return {
    window,
    machine,
    machines: machinesIn(everywhere, now),
    since: uses.map((u) => u.ts).sort()[0] ?? null,
    hints: hintStats(hints),
    rows: [...names].map((name) => rowOf(name, seen(name), index, originOf)).sort(byUse),
  };
}

export const isSkillWindow = (value: string | null): value is SkillWindow =>
  SKILL_WINDOWS.includes(value as SkillWindow);
