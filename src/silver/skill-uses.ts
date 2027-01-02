import type { LoggedEvent } from "../bronze/events";
import { firstPerId } from "./rows";
import { readSilver, type SilverTable } from "./silver";

type SkillRoute = "tool" | "slash";

export interface SkillUse {
  id: string;
  ts: string;
  machine: string;
  session: string | null;
  skill: string;
  via: SkillRoute;
  /** The skill's files when it was loaded; null for a command or a skill PAL has no folder of. */
  hash: string | null;
  /** The subagent that loaded it, null for the main conversation. */
  agentId: string | null;
}

const textOrNull = (value: unknown) => (typeof value === "string" ? value : null);

const use = (event: LoggedEvent, skill: unknown, via: SkillRoute): SkillUse[] =>
  typeof skill === "string" && skill
    ? [
        {
          id: event.id,
          ts: event.ts,
          machine: event.machine,
          session: event.session,
          skill,
          via,
          hash: textOrNull(event.skillHash),
          agentId: textOrNull(event.agentId),
        },
      ]
    : [];

/** A tool call that loaded a skill, or a turn that opened with a slash command, which may name one. */
const usesOf = (event: LoggedEvent): SkillUse[] =>
  event.type === "tool_call"
    ? use(event, event.skill, "tool")
    : use(event, event.command, "slash");

export const skillUsesTable: SilverTable<SkillUse[], SkillUse[]> = {
  name: "skill-uses",
  summary:
    "Every skill the agent loaded with its Skill tool, and every slash command the user typed",
  version: 2,
  window: "all",
  types: ["tool_call", "turn"],
  fromMonth: (events) => firstPerId(events.flatMap(usesOf)),
  combine: (parts) => firstPerId(parts.flat()),
  merge: (earlier, later) => firstPerId([...earlier, ...later]),
};

/** Every use at or after `since`, oldest first; every use when `since` is null. */
export function skillUsesSince(since: Date | null): SkillUse[] {
  if (since === null) return readSilver(skillUsesTable);
  const from = since.toISOString();

  return readSilver(skillUsesTable, undefined, since).filter((u) => u.ts >= from);
}
