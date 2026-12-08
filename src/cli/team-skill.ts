/**
 * pal cli team skill — skills and subagents shared with the whole team,
 * published as team bronze events, installed on each member's machines, and
 * judged in shadow before a member approves new code.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { palHome, toPath } from "../core/paths";
import { judge } from "../inference/judge";
import type { JudgeRequest } from "../inference/judgment";
import {
  applyTeamSkills,
  refreshTeamSkills,
  type SkillRow,
} from "../targets/team-skills";
import { currentLog, myIdentity, syncTeam } from "../team/membership";
import {
  approveCode,
  type Choices,
  chooseSkill,
  codeHash,
  personalChoices,
  pinSkill,
  wantedVersion,
} from "../team/skill-choices";
import {
  type AskJudge,
  ENABLE_JUDGE,
  judgeVersion,
  type Verdict,
  verdicts,
} from "../team/skill-judge";
import { pinTarget, rollbackTarget, versionPair } from "../team/skill-pins";
import { changeSummary } from "../team/skill-risk";
import {
  type Publisher,
  publishSkill,
  readSkillFolder,
  requirePublish,
  type SkillFiles,
  type SkillKind,
  type SkillVersion,
  skillKey,
  type TeamSkill,
  TeamSkillError,
  teamSkills,
  unpublishSkill,
} from "../team/team-skills";
import { group, leaf, UsageError } from "../tools/lib/command";
import { lintSkill } from "../tools/lib/skill-doctor";
import { lintSubagent } from "../tools/subagent-doctor";
import { asUsage } from "./team-errors";

const askJudge: AskJudge = (ask) => judge(ask as unknown as JudgeRequest);

interface Here extends Publisher {
  team: string;
}

async function here(): Promise<Here> {
  const home = palHome();
  const [log, me] = await Promise.all([currentLog(home), myIdentity(home)]);

  return { home, log, member: me.member, team: log.team };
}

const kindOf = (agent: boolean | undefined): SkillKind => (agent ? "agent" : "skill");

function requireName(name: string | undefined): string {
  if (!name) throw new UsageError("Name the skill: pal cli team skill <command> <name>");

  return name;
}

function defaultSource(kind: SkillKind, name: string): string {
  return kind === "agent"
    ? resolve(palHome(), "agents", `${name}.md`)
    : resolve(palHome(), "skills", name);
}

/** The files to publish, once the doctor `pal cli skill doctor` runs has passed. */
function filesToPublish(kind: SkillKind, name: string, from?: string): SkillFiles {
  const source = from ? toPath(from) : defaultSource(kind, name);
  if (!existsSync(source)) throw new TeamSkillError(`Nothing to publish at ${source}`);

  const report = kind === "agent" ? lintSubagent(source) : lintSkill(source);
  if (report.errors > 0)
    throw new TeamSkillError(
      `${name} fails its doctor with ${report.errors} error(s); run pal cli ${kind === "agent" ? "subagent" : "skill"} doctor`
    );

  return kind === "agent"
    ? { [`${name}.md`]: readFileSync(source, "utf-8") }
    : readSkillFolder(source);
}

function skillOf(who: Here, kind: SkillKind, name: string): TeamSkill {
  const skill = teamSkills(who.home, who.log).skills.get(skillKey(kind, name));
  if (!skill) throw new TeamSkillError(`The team has no ${kind} named ${name}`);

  return skill;
}

interface Refreshed {
  team: string;
  rows: SkillRow[];
  refused: string[];
}

export async function refreshSkills(): Promise<Refreshed> {
  const who = await here();
  const { skills, refused } = teamSkills(who.home, who.log);
  const choices = personalChoices(who.team);
  const rows = await refreshTeamSkills(who.team, skills, choices, askJudge);

  return { team: who.team, rows, refused };
}

const QUIET = new Set(["installed", "off", "not added", "withdrawn"]);

function rowLine(row: SkillRow, rating: string | undefined): string {
  const scope = row.required ? "required" : "optional";
  const running =
    row.version && row.version !== row.latest ? `, running v${row.version}` : "";
  const advice = rating && rating !== "benign" ? `, judge says ${rating}` : "";
  const note = row.note ? ` (${row.note})` : "";

  return `${row.name} [${row.kind}] v${row.latest} ${scope}: ${row.state}${running}${advice}${note}`;
}

/** One line per skill; after a sync only the ones that need the member's eye. */
export function printSkillRows(r: Refreshed, opts: { changesOnly?: boolean } = {}) {
  const ratings = verdicts(r.team);
  const shown = opts.changesOnly ? r.rows.filter((row) => !QUIET.has(row.state)) : r.rows;

  for (const row of shown) {
    const verdictKey = `${row.key}|${row.latest}`;
    console.log(`  ${rowLine(row, ratings.get(verdictKey))}`);
  }

  for (const line of r.refused) console.log(`  refused ${line}`);

  if (shown.some((row) => row.state === "awaiting approval"))
    console.log("  New code waits for you: pal cli team skill review <name>");
}

const NAME_ARG = "<name>";
const AGENT = {
  agent: { type: "boolean", description: "A subagent, not a skill" },
} as const;

const publishLeaf = leaf({
  summary: "Publish a skill or subagent to every member as a new version",
  details:
    "Reads ~/.pal/skills/<name>/ or ~/.pal/agents/<name>.md unless --from names another place. The doctor and the credential scan must pass. Needs the publish permission.",
  args: NAME_ARG,
  options: {
    ...AGENT,
    optional: {
      type: "boolean",
      description: "Members add it with `team skill on`; otherwise everyone gets it",
    },
    from: {
      type: "string",
      value: "<path>",
      description: "Publish from this folder or file",
    },
  },
  run: async ({ values, positionals }) => {
    const name = requireName(positionals[0]);
    const kind = kindOf(values.agent);
    const version = await asUsage(async () => {
      const who = await here();
      requirePublish(who);

      return publishSkill(
        who,
        kind,
        name,
        filesToPublish(kind, name, values.from),
        !values.optional
      );
    });
    await asUsage(() => syncTeam(palHome()));
    console.log(`Published ${name} v${version}; members get it at their next team sync`);
  },
});

const unpublishLeaf = leaf({
  summary:
    "Withdraw a skill or subagent from every member; publishing it again restores it",
  args: NAME_ARG,
  options: AGENT,
  run: async ({ values, positionals }) => {
    const name = requireName(positionals[0]);
    await asUsage(async () => unpublishSkill(await here(), kindOf(values.agent), name));
    await asUsage(() => syncTeam(palHome()));
    console.log(`Withdrew ${name}`);
  },
});

const listLeaf = leaf({
  summary: "List the team's skills and subagents and where each stands on this machine",
  run: async () => {
    const who = await asUsage(here);
    const { skills, refused } = teamSkills(who.home, who.log);
    const choices = personalChoices(who.team);
    const rows: SkillRow[] = [...skills.entries()].map(([key, s]) => {
      const wanted = wantedVersion(key, s, choices);

      return {
        key,
        kind: s.latest.kind,
        name: s.latest.name,
        state: wanted.state,
        version: wanted.version?.version ?? null,
        latest: s.latest.version,
        required: s.latest.required,
      };
    });
    if (rows.length === 0) console.log("The team has published no skills yet");
    printSkillRows({ team: who.team, rows, refused });
  },
});

const reviewLeaf = leaf({
  summary: "Show what the newest version changes, the risk checks and the judge's advice",
  args: NAME_ARG,
  options: AGENT,
  run: async ({ values, positionals }) => {
    const who = await asUsage(here);
    const kind = kindOf(values.agent);
    const skill = await asUsage(() => skillOf(who, kind, requireName(positionals[0])));
    const key = skillKey(kind, skill.latest.name);
    const base = wantedVersion(key, skill, personalChoices(who.team)).version;
    const before =
      base?.version === skill.latest.version ? (skill.history.at(-2) ?? null) : base;
    const verdict = await judgeVersion(who.team, before, skill.latest, askJudge);
    printReview(skill.latest, before, verdict);
  },
});

function printReview(
  latest: SkillVersion,
  before: SkillVersion | null,
  verdict: Verdict
) {
  const against = before ? `v${before.version}` : "nothing";
  const flag = latest.kind === "agent" ? " --agent" : "";
  console.log(
    `${latest.name} v${latest.version} by ${latest.publisher}, against ${against}`
  );
  console.log(changeSummary(before?.files ?? null, latest.files) || "(no line changed)");

  for (const f of verdict.findings) console.log(`  check: ${f.kind}: ${f.detail}`);

  console.log(
    verdict.rating === "off"
      ? `Judge: off; it would send the changed lines to a model. Turn it on with: ${ENABLE_JUDGE}`
      : `Judge (advice only, shadow mode): ${verdict.rating}`
  );

  if (codeHash(latest.files))
    console.log(
      `Approve its code with: pal cli team skill approve ${latest.name}${flag} --version v${latest.version}`
    );
}

async function applyHere(who: Here): Promise<SkillRow[]> {
  const { skills } = teamSkills(who.home, who.log);

  return applyTeamSkills(who.team, skills, personalChoices(who.team));
}

const approveLeaf = leaf({
  summary:
    "Approve the code in a skill's newest version, so it installs on your machines",
  details:
    "--version names the version you reviewed; a newer one published since is refused, so it is reviewed first.",
  args: NAME_ARG,
  options: {
    ...AGENT,
    version: {
      type: "string",
      value: "<vN>",
      description: "The version you reviewed; it must be the newest",
    },
  },
  run: async ({ values, positionals }) => {
    const reviewed = versionNumber(values.version, "--version");
    const who = await asUsage(here);
    const skill = await asUsage(() =>
      skillOf(who, kindOf(values.agent), requireName(positionals[0]))
    );
    if (skill.latest.version !== reviewed)
      throw new UsageError(
        `${skill.latest.name} is at v${skill.latest.version}, not v${reviewed}; review it first: pal cli team skill review ${skill.latest.name}${values.agent ? " --agent" : ""}`
      );
    approveCode(who.team, skill.latest);
    const row = (await applyHere(who)).find((r) => r.name === skill.latest.name);
    console.log(
      `Approved ${skill.latest.name} v${skill.latest.version}: ${row?.state ?? "unknown"}`
    );
  },
});

function choiceLeaf(on: boolean) {
  return leaf({
    summary: on
      ? "Turn a team skill on for you, or add an optional one"
      : "Turn a team skill off for you; it is unlinked from every agent",
    args: NAME_ARG,
    options: AGENT,
    run: async ({ values, positionals }) => {
      const who = await asUsage(here);
      const skill = await asUsage(() =>
        skillOf(who, kindOf(values.agent), requireName(positionals[0]))
      );
      chooseSkill(who.team, skill.latest.kind, skill.latest.name, on);
      const row = (await applyHere(who)).find((r) => r.name === skill.latest.name);
      console.log(`${skill.latest.name}: ${row?.state ?? "unknown"}`);
    },
  });
}

const historyLeaf = leaf({
  summary: "Every version of a team skill, from team bronze",
  args: NAME_ARG,
  options: AGENT,
  run: async ({ values, positionals }) => {
    const who = await asUsage(here);
    const skill = await asUsage(() =>
      skillOf(who, kindOf(values.agent), requireName(positionals[0]))
    );

    for (const v of skill.history)
      console.log(
        `v${v.version} ${v.ts} by ${v.publisher} ${v.hash.slice(0, 12)}${codeHash(v.files) ? " (has code)" : ""}`
      );

    if (!skill.live) console.log("Withdrawn; publishing it again restores it");
  },
});

const versionNumber = (text: string | undefined, what: string): number => {
  const n = Number(String(text ?? "").replace(/^v/, ""));
  if (!Number.isInteger(n) || n < 1)
    throw new UsageError(`${what}: give a version like v2`);

  return n;
};

async function holdVersion(
  agent: boolean | undefined,
  name: string,
  pick: (key: string, skill: TeamSkill, choices: Choices) => SkillVersion
) {
  const who = await asUsage(here);
  const skill = await asUsage(() => skillOf(who, kindOf(agent), name));
  const key = skillKey(skill.latest.kind, skill.latest.name);
  const target = await asUsage(() => pick(key, skill, personalChoices(who.team)));
  pinSkill(who.team, skill.latest.kind, skill.latest.name, target.version);
  await applyHere(who);
  console.log(
    `${name}: pinned at v${target.version}; pal cli team skill unpin ${name} follows new versions again`
  );
}

const pinLeaf = leaf({
  summary: "Hold a team skill at one version on your machines",
  args: NAME_ARG,
  options: {
    ...AGENT,
    version: {
      type: "string",
      value: "<vN>",
      description: "The version; default the one running",
    },
  },
  run: async ({ values, positionals }) => {
    const wanted = values.version
      ? versionNumber(values.version, "--version")
      : undefined;
    await holdVersion(values.agent, requireName(positionals[0]), (key, skill, choices) =>
      pinTarget(key, skill, choices, wanted)
    );
  },
});

const rollbackLeaf = leaf({
  summary: "Go back to the version before the one running, and hold it there",
  args: NAME_ARG,
  options: AGENT,
  run: async ({ values, positionals }) => {
    await holdVersion(values.agent, requireName(positionals[0]), rollbackTarget);
  },
});

const unpinLeaf = leaf({
  summary: "Follow the team's newest version of a skill again",
  args: NAME_ARG,
  options: AGENT,
  run: async ({ values, positionals }) => {
    const who = await asUsage(here);
    const skill = await asUsage(() =>
      skillOf(who, kindOf(values.agent), requireName(positionals[0]))
    );
    pinSkill(who.team, skill.latest.kind, skill.latest.name, 0);
    const row = (await applyHere(who)).find(
      (r) => r.key === skillKey(skill.latest.kind, skill.latest.name)
    );
    console.log(`${skill.latest.name}: ${row?.state ?? "unknown"}`);
  },
});

const diffLeaf = leaf({
  summary: "Every line one version of a team skill changes against another",
  args: "<name> <vN> <vM>",
  options: AGENT,
  run: async ({ values, positionals }) => {
    const [name, from, to] = positionals;
    const who = await asUsage(here);
    const skill = await asUsage(() =>
      skillOf(who, kindOf(values.agent), requireName(name))
    );
    const [a, b] = await asUsage(() =>
      versionPair(skill, versionNumber(from, "<vN>"), versionNumber(to, "<vM>"))
    );
    console.log(changeSummary(a.files, b.files) || "(no line changed)");
  },
});

export const skillCommand = group({
  summary: "Skills and subagents shared with the team",
  commands: {
    publish: publishLeaf,
    unpublish: unpublishLeaf,
    list: listLeaf,
    review: reviewLeaf,
    approve: approveLeaf,
    on: choiceLeaf(true),
    off: choiceLeaf(false),
    history: historyLeaf,
    diff: diffLeaf,
    pin: pinLeaf,
    unpin: unpinLeaf,
    rollback: rollbackLeaf,
  },
});
