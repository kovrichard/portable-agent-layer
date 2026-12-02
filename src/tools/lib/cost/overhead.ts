import { localDay } from "../../../core/wall-clock";
import type { InjectedSession } from "../../../silver/context-injections";

type Tier = "instructionsChars" | "semiStaticChars" | "dynamicChars";

export interface Overhead {
  since: string;
  sessions: number;
  perSession: Record<Tier, number>;
}

/** A compacted session is injected again; its injections add up. */
export function contextOverhead(sessions: InjectedSession[]): Overhead | null {
  const [first] = sessions.map((s) => s.since).sort();
  if (first === undefined) return null;
  const average = (tier: Tier) =>
    sessions.reduce((sum, s) => sum + s[tier], 0) / sessions.length;

  return {
    since: localDay(new Date(first)),
    sessions: sessions.length,
    perSession: {
      instructionsChars: average("instructionsChars"),
      semiStaticChars: average("semiStaticChars"),
      dynamicChars: average("dynamicChars"),
    },
  };
}
