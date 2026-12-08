/**
 * The team skill and team agent command groups: skills and subagents shared
 * with the whole team, published as team bronze events, installed on each
 * member's machines once they approve each version, and judged in shadow.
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
import { saveAwaiting } from "../team/awaiting";
import { currentLog, myIdentity, syncTeam } from "../team/membership";
import {
  approveVersion,
  type Choices,
  chooseSkill,
  codeHash,
  personalChoices,
  pinSkill,
  runnable,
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
  kindCommand,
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

const nounOf = (kind: SkillKind) => (kind === "agent" ? "subagent" : "skill");

function requireName(kind: SkillKind, name: string | undefined): string {
  if (!name)
    throw new UsageError(
      `Name the ${nounOf(kind)}: ${kindCommand(kind)} <command> <name>`
    );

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
  const rows = noteAwaiting(
    who,
    await refreshTeamSkills(who.team, skills, choices, askJudge)
  );

  return { team: who.team, rows, refused };
}

/** Keeps what waits for approval where the session notice reads it; returns the rows. */
function noteAwaiting(who: Here, rows: SkillRow[]): SkillRow[] {
  const awaiting = rows
    .filter((row) => row.state === "awaiting approval")
    .map((row) => ({ name: row.name, kind: row.kind, version: row.latest }));
  saveAwaiting(who.home, who.team, awaiting);

  return rows;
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
  const waiting = new Set(
    shown.filter((row) => row.state === "awaiting approval").map((row) => row.kind)
  );

  for (const kind of ["skill", "agent"] as const)
    if (waiting.has(kind))
      console.log(
        `  New versions wait for your approval: ${kindCommand(kind)} review <name>`
      );
}

const NAME_ARG = "<name>";

const versionNumber = (text: string | undefined, what: string): number => {
  const n = Number(String(text ?? "").replace(/^v/, ""));
  if (!Number.isInteger(n) || n < 1)
    throw new UsageError(`${what}: give a version like v2`);

  return n;
};

async function applyHere(who: Here): Promise<SkillRow[]> {
  const { skills } = teamSkills(who.home, who.log);

  return noteAwaiting(who, applyTeamSkills(who.team, skills, personalChoices(who.team)));
}

/** The member, this machine's team, and the named skill or subagent. */
async function named(kind: SkillKind, name: string | undefined) {
  const who = await asUsage(here);
  const skill = await asUsage(() => skillOf(who, kind, requireName(kind, name)));

  return { who, skill };
}

/** Re-applies this member's choices and returns the named one's state. */
async function stateAfter(who: Here, skill: TeamSkill): Promise<string> {
  const key = skillKey(skill.latest.kind, skill.latest.name);

  return (await applyHere(who)).find((r) => r.key === key)?.state ?? "unknown";
}

function publishLeaf(kind: SkillKind) {
  const noun = nounOf(kind);

  return leaf({
    summary: `Publish a ${noun} to every member as a new version`,
    details: `Reads ${kind === "agent" ? "~/.pal/agents/<name>.md" : "~/.pal/skills/<name>/"} unless --from names another place. The doctor and the credential scan must pass. Needs the publish permission. Publishing approves it for you; every other member approves it before it runs for them.`,
    args: NAME_ARG,
    options: {
      optional: {
        type: "boolean",
        description: `Members add it with \`${kindCommand(kind)} on\`; otherwise everyone gets it`,
      },
      from: {
        type: "string",
        value: "<path>",
        description: `Publish from this ${kind === "agent" ? "file" : "folder"}`,
      },
    },
    run: async ({ values, positionals }) => {
      const name = requireName(kind, positionals[0]);
      const version = await asUsage(async () => {
        const who = await here();
        requirePublish(who);
        const files = filesToPublish(kind, name, values.from);
        const published = publishSkill(who, kind, name, files, !values.optional);
        approveVersion(who.team, skillOf(who, kind, name).latest);

        return published;
      });
      await asUsage(() => syncTeam(palHome()));
      console.log(
        `Published ${name} v${version}; members get it at their next team sync`
      );
    },
  });
}

function unpublishLeaf(kind: SkillKind) {
  return leaf({
    summary: `Withdraw a ${nounOf(kind)} from every member; publishing it again restores it`,
    args: NAME_ARG,
    run: async ({ positionals }) => {
      const name = requireName(kind, positionals[0]);
      await asUsage(async () => unpublishSkill(await here(), kind, name));
      await asUsage(() => syncTeam(palHome()));
      console.log(`Withdrew ${name}`);
    },
  });
}

function listLeaf(kind: SkillKind) {
  return leaf({
    summary: `List the team's ${nounOf(kind)}s and where each stands on this machine`,
    run: async () => {
      const who = await asUsage(here);
      const { skills, refused } = teamSkills(who.home, who.log);
      const choices = personalChoices(who.team);
      const rows: SkillRow[] = [...skills.entries()]
        .filter(([, s]) => s.latest.kind === kind)
        .map(([key, s]) => {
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
      if (rows.length === 0)
        console.log(`The team has published no ${nounOf(kind)}s yet`);
      printSkillRows({ team: who.team, rows, refused });
    },
  });
}

function printReview(
  latest: SkillVersion,
  before: SkillVersion | null,
  verdict: Verdict,
  approved: boolean
) {
  const against = before ? `v${before.version}` : "nothing";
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

  if (!approved)
    console.log(
      `Approve it with: ${kindCommand(latest.kind)} approve ${latest.name} --version v${latest.version}`
    );
}

function reviewLeaf(kind: SkillKind) {
  return leaf({
    summary:
      "Show what the newest version changes, the risk checks and the judge's advice",
    args: NAME_ARG,
    run: async ({ positionals }) => {
      const { who, skill } = await named(kind, positionals[0]);
      const key = skillKey(kind, skill.latest.name);
      const choices = personalChoices(who.team);
      const base = wantedVersion(key, skill, choices).version;
      const before =
        base?.version === skill.latest.version ? (skill.history.at(-2) ?? null) : base;
      const verdict = await judgeVersion(who.team, before, skill.latest, askJudge);
      printReview(skill.latest, before, verdict, runnable(key, skill.latest, choices));
    },
  });
}

function approveLeaf(kind: SkillKind) {
  return leaf({
    summary: `Approve a ${nounOf(kind)}'s newest version, so it installs on your machines`,
    details:
      "--version names the version you reviewed; a newer one published since is refused, so it is reviewed first.",
    args: NAME_ARG,
    options: {
      version: {
        type: "string",
        value: "<vN>",
        description: "The version you reviewed; it must be the newest",
      },
    },
    run: async ({ values, positionals }) => {
      const reviewed = versionNumber(values.version, "--version");
      const { who, skill } = await named(kind, positionals[0]);
      const { name, version } = skill.latest;
      if (version !== reviewed)
        throw new UsageError(
          `${name} is at v${version}, not v${reviewed}; review it first: ${kindCommand(kind)} review ${name}`
        );
      approveVersion(who.team, skill.latest);
      console.log(`Approved ${name} v${version}: ${await stateAfter(who, skill)}`);
    },
  });
}

function choiceLeaf(kind: SkillKind, on: boolean) {
  const noun = nounOf(kind);

  return leaf({
    summary: on
      ? `Turn a team ${noun} on for you, or add an optional one`
      : `Turn a team ${noun} off for you; it is removed from every agent`,
    args: NAME_ARG,
    run: async ({ positionals }) => {
      const { who, skill } = await named(kind, positionals[0]);
      chooseSkill(who.team, kind, skill.latest.name, on);
      console.log(`${skill.latest.name}: ${await stateAfter(who, skill)}`);
    },
  });
}

function historyLeaf(kind: SkillKind) {
  return leaf({
    summary: `Every version of a team ${nounOf(kind)}, from team bronze`,
    args: NAME_ARG,
    run: async ({ positionals }) => {
      const { skill } = await named(kind, positionals[0]);

      for (const v of skill.history)
        console.log(
          `v${v.version} ${v.ts} by ${v.publisher} ${v.hash.slice(0, 12)}${codeHash(v.files) ? " (has code)" : ""}`
        );

      if (!skill.live) console.log("Withdrawn; publishing it again restores it");
    },
  });
}

async function holdVersion(
  kind: SkillKind,
  name: string | undefined,
  pick: (key: string, skill: TeamSkill, choices: Choices) => SkillVersion
) {
  const { who, skill } = await named(kind, name);
  const key = skillKey(kind, skill.latest.name);
  const target = await asUsage(() => pick(key, skill, personalChoices(who.team)));
  pinSkill(who.team, kind, skill.latest.name, target.version);
  await applyHere(who);
  console.log(
    `${skill.latest.name}: pinned at v${target.version}; ${kindCommand(kind)} unpin ${skill.latest.name} follows new versions again`
  );
}

function pinLeaf(kind: SkillKind) {
  return leaf({
    summary: `Hold a team ${nounOf(kind)} at one version on your machines`,
    args: NAME_ARG,
    options: {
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
      await holdVersion(kind, positionals[0], (key, skill, choices) =>
        pinTarget(key, skill, choices, wanted)
      );
    },
  });
}

function rollbackLeaf(kind: SkillKind) {
  return leaf({
    summary: "Go back to the version before the one running, and hold it there",
    args: NAME_ARG,
    run: async ({ positionals }) => {
      await holdVersion(kind, positionals[0], rollbackTarget);
    },
  });
}

function unpinLeaf(kind: SkillKind) {
  return leaf({
    summary: `Follow the team's newest version of a ${nounOf(kind)} again`,
    args: NAME_ARG,
    run: async ({ positionals }) => {
      const { who, skill } = await named(kind, positionals[0]);
      pinSkill(who.team, kind, skill.latest.name, 0);
      console.log(`${skill.latest.name}: ${await stateAfter(who, skill)}`);
    },
  });
}

function diffLeaf(kind: SkillKind) {
  return leaf({
    summary: `Every line one version of a team ${nounOf(kind)} changes against another`,
    args: "<name> <vN> <vM>",
    run: async ({ positionals }) => {
      const [name, from, to] = positionals;
      const { skill } = await named(kind, name);
      const [a, b] = await asUsage(() =>
        versionPair(skill, versionNumber(from, "<vN>"), versionNumber(to, "<vM>"))
      );
      console.log(changeSummary(a.files, b.files) || "(no line changed)");
    },
  });
}

function sharedCommand(kind: SkillKind) {
  return group({
    summary: `${kind === "agent" ? "Subagents" : "Skills"} shared with the team`,
    commands: {
      publish: publishLeaf(kind),
      unpublish: unpublishLeaf(kind),
      list: listLeaf(kind),
      review: reviewLeaf(kind),
      approve: approveLeaf(kind),
      on: choiceLeaf(kind, true),
      off: choiceLeaf(kind, false),
      history: historyLeaf(kind),
      diff: diffLeaf(kind),
      pin: pinLeaf(kind),
      unpin: unpinLeaf(kind),
      rollback: rollbackLeaf(kind),
    },
  });
}

export const skillCommand = sharedCommand("skill");
export const agentCommand = sharedCommand("agent");
