/**
 * Choosing how much PAL does on its own: the slider at setup and behind
 * `pal cli mode`, and the two settings it writes, the machine's and a project's.
 */

import { modeIn, waitsForPowers, whatItDoes } from "../context/mode";
import { isMode, MODES, type Mode } from "../core/modes";
import { raw as readSettings } from "../core/settings";
import { scopeOf } from "../progress/progress-tree";
import { readAllProjects } from "../progress/projects";
import { leaf, UsageError } from "../tools/lib/command";
import { setSetting } from "./settings-command";
import { askSlider, type Slider } from "./ui/slider";
import { createStyle } from "./ui/style";

/** A registered project, or null for every project without a level of its own. */
type LevelOwner = string | null;

const NOT_ON_YET =
  "Not switched on yet: for now it works like Proactive and still asks before it pushes, merges, releases, deletes or spends.";

const label = (mode: Mode) => `${mode[0].toUpperCase()}${mode.slice(1)}`;

const says = (mode: Mode): string[] => [
  whatItDoes(mode),
  ...(waitsForPowers(mode) ? [NOT_ON_YET] : []),
];

const levelSlider = (question: string): Slider => ({
  question,
  stops: MODES.map((mode) => ({ label: label(mode), says: says(mode) })),
});

const isRegistered = (name: string) =>
  readAllProjects().some((project) => project.name === name);

/** The project of a folder, or null when the folder belongs to none. */
function ownerOf(cwd: string): LevelOwner {
  const scope = scopeOf(cwd);

  return isRegistered(scope) ? scope : null;
}

const levelOf = (owner: LevelOwner): Mode => modeIn(readSettings(), owner);

/** The projects are written as one value, because a project's name may hold the dot that splits a key. */
export function setLevel(owner: LevelOwner, mode: Mode): void {
  if (owner === null) setSetting("mode.default", mode);
  else {
    const projects = { ...readSettings().mode?.projects, [owner]: mode };
    setSetting("mode.projects", JSON.stringify(projects));
  }
}

export const atTerminal = (): boolean =>
  process.stdin.isTTY === true && process.stdout.isTTY === true;

/** The level the person picked, or null when they skipped. */
export async function chooseLevel(question: string, start: Mode): Promise<Mode | null> {
  const chosen = await askSlider(
    createStyle(),
    levelSlider(question),
    MODES.indexOf(start)
  );

  return chosen === null ? null : MODES[chosen];
}

const ownerName = (owner: LevelOwner) =>
  owner ?? "Default, for projects without their own level";

const levelLine = (owner: LevelOwner): string => `${ownerName(owner)}: ${levelOf(owner)}`;

function levelRow(mode: Mode): string {
  const widest = Math.max(...MODES.map(({ length }) => length));

  return `  ${mode.padEnd(widest)}  ${says(mode).join(" ")}`;
}

const LEVEL_ROWS = MODES.map(levelRow).join("\n");

/** Where things stand and what the levels mean, for a reader who cannot move a slider. */
function levelsText(owner: LevelOwner): string {
  return [
    ...(owner === null ? [] : [levelLine(owner)]),
    levelLine(null),
    "",
    LEVEL_ROWS,
    "",
    "Change it: pal cli mode set <level>, with --default for the machine",
  ].join("\n");
}

const questionFor = (owner: LevelOwner) =>
  owner === null
    ? "How much should PAL do on its own by default?"
    : `How much should PAL do on its own in ${owner}?`;

function namedOwner(project: string | undefined, machine: boolean): LevelOwner {
  if (machine && project)
    throw new UsageError("--default and --project name two different levels; pick one");

  if (machine) return null;

  if (project && !isRegistered(project))
    throw new UsageError(`no project is named ${project}`);

  return project ?? ownerOf(process.cwd());
}

function knownLevel(text: string): Mode {
  if (isMode(text)) return text;

  throw new UsageError(`${text} is no level; choose one of ${MODES.join(", ")}`);
}

function change(owner: LevelOwner, mode: Mode): void {
  setLevel(owner, mode);
  console.log(
    [
      levelLine(owner),
      ...(waitsForPowers(mode) ? [NOT_ON_YET] : []),
      "New sessions follow it; a running one does after its next compaction.",
    ].join("\n")
  );
}

export const setLevelCommand = leaf({
  summary: "See or change the level: with a slider in a terminal, or by its name",
  args: "[level]",
  details: `Levels, each adding to the one before:\n${LEVEL_ROWS}\n\nIt changes the project of this folder, or the default when the folder belongs to no project. Only you can change a level: PAL refuses it when an agent tries.`,
  options: {
    default: { type: "boolean", description: "The level of projects without their own" },
    project: { type: "string", description: "Another project, by its name" },
  },
  run: async ({ positionals: [level], values }) => {
    const owner = namedOwner(values.project, values.default === true);

    if (level) return change(owner, knownLevel(level));

    if (!atTerminal()) return console.log(levelsText(owner));
    const chosen = await chooseLevel(questionFor(owner), levelOf(owner));
    if (chosen) change(owner, chosen);
  },
});
