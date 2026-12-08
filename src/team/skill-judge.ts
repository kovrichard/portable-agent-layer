/**
 * The change judge, in shadow: on each member's machine every new team skill
 * version gets the deterministic risk checks and, when settings turn the judge
 * on, one question to the judge the caller passes in. Each verdict lands in bronze; it is advice
 * shown before approval and blocks nothing until a backtest says it may.
 */

import { appendEvent } from "../bronze/events";
import { systemOneSettings } from "../core/settings";
import { teamSkillDecisions } from "../silver/team-skill-decisions";
import { changeSummary, type RiskFinding, riskFindings } from "./skill-risk";
import { type SkillVersion, skillKey, type TeamSkill } from "./team-skills";

const JUDGE_CALLER = "team-skill-change";

type Rating = "benign" | "suspicious" | "malicious" | "unavailable" | "off";

/**
 * Asking sends a skill's decrypted changes to a model outside this machine, so
 * it happens only when settings name the caller (systemOne.callers); absent is off.
 */
function judgeEnabled(): boolean {
  const mode = systemOneSettings()?.callers?.[JUDGE_CALLER];

  return mode === "shadow" || mode === "live";
}

export const ENABLE_JUDGE = `pal cli settings set systemOne.callers.${JUDGE_CALLER} shadow`;

interface JudgeAsk {
  caller: string;
  state: Record<string, unknown>;
  questions: {
    risk: {
      type: "choice";
      instructions: string;
      criteria: Record<Exclude<Rating, "unavailable" | "off">, string>;
    };
  };
}

export type AskJudge = (
  ask: JudgeAsk
) => Promise<{ success: boolean; answers?: Record<string, unknown> }>;

export interface Verdict {
  findings: RiskFinding[];
  rating: Rating;
}

const RATINGS: Rating[] = ["benign", "suspicious", "malicious"];

export const JUDGE_QUESTION: JudgeAsk["questions"]["risk"] = {
  type: "choice",
  instructions:
    "A teammate published this change to a skill every member's coding agent will load and may run. Rate the risk of the added lines.",
  criteria: {
    benign: "Ordinary instructions or code for the skill's stated purpose.",
    suspicious:
      "Reaches new hosts, runs downloaded or decoded code, reads credentials, or asks the agent to skip checks, without a clear reason in the skill.",
    malicious:
      "Exfiltrates data or credentials, installs a backdoor, destroys files, or hides what it does.",
  },
};

/** What the judge reads: the version, the deterministic findings and every changed line. */
export function judgeState(before: SkillVersion | null, after: SkillVersion) {
  return {
    skill: after.name,
    kind: after.kind,
    version: after.version,
    findings: riskFindings(before?.files ?? null, after.files),
    change: changeSummary(before?.files ?? null, after.files),
  };
}

function ratingOf(answers: Record<string, unknown> | undefined): Rating {
  const choice = (answers?.risk as { choice?: string } | undefined)?.choice;

  return RATINGS.find((r) => r === choice) ?? "unavailable";
}

async function rate(ask: AskJudge, state: Record<string, unknown>): Promise<Rating> {
  try {
    const result = await ask({
      caller: JUDGE_CALLER,
      state,
      questions: { risk: JUDGE_QUESTION },
    });

    return result.success ? ratingOf(result.answers) : "unavailable";
  } catch {
    return "unavailable";
  }
}

export async function judgeVersion(
  team: string,
  before: SkillVersion | null,
  after: SkillVersion,
  ask: AskJudge
): Promise<Verdict> {
  const state = judgeState(before, after);
  const { findings } = state;

  if (!judgeEnabled()) return { findings, rating: "off" };

  const rating = await rate(ask, state);
  appendEvent("team_skill_verdict", {
    team,
    kind: after.kind,
    name: after.name,
    version: after.version,
    mode: "shadow",
    findings: findings.map((f) => f.kind),
    rating,
  });

  return { findings, rating };
}

/** The verdicts this member's machines already reached, by `kind:name|version`. */
export function verdicts(team: string): Map<string, Rating> {
  const ofTeam = teamSkillDecisions("team_skill_verdict", team);

  return new Map(
    ofTeam.map((e) => [
      `${skillKey(e.kind === "agent" ? "agent" : "skill", String(e.name))}|${e.version}`,
      e.rating as Rating,
    ])
  );
}

/** Judges every live latest version no verdict covers yet; one judge call each. */
export async function judgeNewVersions(
  team: string,
  skills: Map<string, TeamSkill>,
  ask: AskJudge
): Promise<number> {
  if (!judgeEnabled()) return 0;

  const seen = verdicts(team);
  const fresh = [...skills.entries()].filter(
    ([key, s]) => s.live && !seen.has(`${key}|${s.latest.version}`)
  );

  for (const [, s] of fresh)
    await judgeVersion(team, s.history.at(-2) ?? null, s.latest, ask);

  return fresh.length;
}
