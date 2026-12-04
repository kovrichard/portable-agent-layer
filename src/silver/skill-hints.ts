import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";
import { type SkillUse, skillUsesSince } from "./skill-uses";
import { measuredTurns } from "./turns";

/** An hour without the next prompt or a load means the agent moved on without it. */
const SETTLED_MS = 3_600_000;

export const skillHintsTable = eventsOfTypeTable({
  name: "skill-hints",
  summary: "Every skill hint the prompt matcher showed, with the triggers that matched",
  type: "skill_hinted",
  kept: ["machine", "session", "skill", "triggers"],
});

type HintVerdict = "used" | "misfired" | "open";

export interface SkillHint {
  id: string;
  ts: string;
  machine: string;
  session: string | null;
  skill: string;
  triggers: string[];
  verdict: HintVerdict;
}

interface Prompt {
  ts: string;
  command: unknown;
}

export interface Evidence {
  promptsBySession: Map<unknown, Prompt[]>;
  /** Every use; a slash command sits on a prompt, so only a Skill tool load can fall between two. */
  loads: SkillUse[];
  now: Date;
}

const textsOf = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];

/** Each session's prompts in time order, however sync appended them. */
function promptsBySession(turns: LoggedEvent[]): Map<unknown, Prompt[]> {
  const bySession = Map.groupBy(turns, (t) => t.session);

  return new Map(
    [...bySession].map(([session, own]) => [
      session,
      own
        .map((t) => ({ ts: t.ts, command: t.command }))
        .sort((a, b) => a.ts.localeCompare(b.ts)),
    ])
  );
}

interface Hinted {
  ts: string;
  session: unknown;
  skill?: unknown;
}

/** The ts of the first prompt after `ts` in the session, or undefined when none came yet. */
export const nextPromptTs = (
  session: unknown,
  ts: string,
  { promptsBySession }: Evidence
): string | undefined => promptsBySession.get(session)?.find((p) => p.ts > ts)?.ts;

/** Used when the hint's own prompt ran the skill or the agent loaded it before the next prompt. */
export function verdictOf(hint: Hinted, evidence: Evidence): HintVerdict {
  const { promptsBySession, loads, now } = evidence;
  const own = promptsBySession
    .get(hint.session)
    ?.filter((p) => p.ts <= hint.ts)
    .at(-1);
  const next = nextPromptTs(hint.session, hint.ts, evidence);
  const loaded = loads.some(
    (u) =>
      u.session === hint.session &&
      u.skill === hint.skill &&
      u.ts > hint.ts &&
      (next === undefined || u.ts < next)
  );

  if (own?.command === hint.skill || loaded) return "used";

  const settled = now.getTime() - Date.parse(hint.ts) > SETTLED_MS;

  return next !== undefined || settled ? "misfired" : "open";
}

/** The prompts and skill loads from `from` on that decide whether a hint was followed. */
export const hintEvidence = (from: Date, now: Date): Evidence => ({
  promptsBySession: promptsBySession(measuredTurns(from)),
  loads: skillUsesSince(from),
  now,
});

/** Every hint shown at or after `since` (all of them when null), each with its verdict as of `now`. */
export function skillHintsSince(since: Date | null, now: Date = new Date()): SkillHint[] {
  const from = since ?? new Date(0);
  const hints = eventsFrom(skillHintsTable, from);
  const evidence = hintEvidence(from, now);

  return hints
    .filter(
      (h) => typeof h.session === "string" && typeof h.skill === "string" && h.skill
    )
    .map((h) => ({
      id: h.id,
      ts: h.ts,
      machine: h.machine,
      session: h.session,
      skill: String(h.skill),
      triggers: textsOf(h.triggers),
      verdict: verdictOf(h, evidence),
    }));
}
