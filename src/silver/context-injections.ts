import type { LoggedEvent } from "../bronze/events";
import { readSilver, type SilverTable } from "./silver";

/** What PAL injected into one session at its start, every injection after a compaction added. */
export interface InjectedSession {
  session: string;
  since: string;
  instructionsChars: number;
  semiStaticChars: number;
  dynamicChars: number;
}

const charsOf = (value: unknown) => (typeof value === "number" ? value : 0);

function merged(sessions: InjectedSession[]): InjectedSession[] {
  const bySession = new Map<string, InjectedSession>();

  for (const s of sessions) {
    const seen = bySession.get(s.session);
    bySession.set(
      s.session,
      seen === undefined
        ? { ...s }
        : {
            session: s.session,
            since: seen.since < s.since ? seen.since : s.since,
            instructionsChars: seen.instructionsChars + s.instructionsChars,
            semiStaticChars: seen.semiStaticChars + s.semiStaticChars,
            dynamicChars: seen.dynamicChars + s.dynamicChars,
          }
    );
  }

  return [...bySession.values()];
}

/** An injection with no session counts as a session of its own. */
export function injectedSessionsOf(events: LoggedEvent[]): InjectedSession[] {
  const injections = new Map(
    events.filter((e) => e.type === "context_injected").map((e) => [e.id, e])
  );

  return merged(
    [...injections.values()].map((e) => ({
      session: e.session ?? e.id,
      since: e.ts,
      instructionsChars: charsOf(e.instructionsChars),
      semiStaticChars: charsOf(e.semiStaticChars),
      dynamicChars: charsOf(e.dynamicChars),
    }))
  );
}

export const contextInjectionsTable: SilverTable<InjectedSession[], InjectedSession[]> = {
  name: "context-injections",
  summary: "The context PAL injected into each session, in characters per tier",
  version: 1,
  window: "all",
  types: ["context_injected"],
  fromMonth: injectedSessionsOf,
  combine: (parts) => merged(parts.flat()),
};

export const injectedSessions = (asOf?: Date): InjectedSession[] =>
  readSilver(contextInjectionsTable, asOf);
