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

interface Evidence {
  promptsBySession: Map<string, Prompt[]>;
  loads: SkillUse[];
  now: Date;
}

const textsOf = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];

function promptsBySession(turns: LoggedEvent[]): Map<string, Prompt[]> {
  const bySession = Map.groupBy(
    turns.filter((t) => typeof t.session === "string"),
    (t) => String(t.session)
  );

  return new Map(
    [...bySession].map(([session, own]) => [
      session,
      own
        .map((t) => ({ ts: t.ts, command: t.command }))
        .sort((a, b) => a.ts.localeCompare(b.ts)),
    ])
  );
}

/** Used when the hint's own prompt ran the skill or the agent loaded it before the next prompt. */
function verdictOf(
  hint: LoggedEvent,
  { promptsBySession, loads, now }: Evidence
): HintVerdict {
  const prompts = promptsBySession.get(String(hint.session)) ?? [];
  const own = prompts.filter((p) => p.ts <= hint.ts).at(-1);
  const next = prompts.find((p) => p.ts > hint.ts);
  const loaded = loads.some(
    (u) =>
      u.session === hint.session &&
      u.skill === hint.skill &&
      u.ts > hint.ts &&
      (next === undefined || u.ts < next.ts)
  );

  if (own?.command === hint.skill || loaded) return "used";

  const settled = now.getTime() - Date.parse(hint.ts) > SETTLED_MS;

  return next !== undefined || settled ? "misfired" : "open";
}

/** Every hint shown at or after `since` (all of them when null), each with its verdict as of `now`. */
export function skillHintsSince(since: Date | null, now: Date = new Date()): SkillHint[] {
  const hints = eventsFrom(skillHintsTable, since ?? new Date(0));
  const evidence: Evidence = {
    promptsBySession: promptsBySession(measuredTurns(since ?? undefined)),
    loads: skillUsesSince(since).filter((u) => u.via === "tool"),
    now,
  };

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
