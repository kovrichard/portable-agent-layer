import type { LoggedEvent } from "../bronze/events";
import { lastPerId } from "./rows";
import { readSilver, type SilverTable } from "./silver";

/** What PAL injected into one session at its start, every injection after a compaction added. */
export interface InjectedSession {
  session: string;
  machine: string;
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
            machine: seen.machine,
            since: seen.since < s.since ? seen.since : s.since,
            instructionsChars: seen.instructionsChars + s.instructionsChars,
            semiStaticChars: seen.semiStaticChars + s.semiStaticChars,
            dynamicChars: seen.dynamicChars + s.dynamicChars,
          }
    );
  }

  return [...bySession.values()];
}

/** One injection, kept by its event so an injection logged twice counts once. */
interface Injection extends InjectedSession {
  id: string;
}

/** An injection with no session counts as a session of its own. */
const injectionOf = (e: LoggedEvent): Injection => ({
  id: e.id,
  session: e.session ?? e.id,
  machine: e.machine,
  since: e.ts,
  instructionsChars: charsOf(e.instructionsChars),
  semiStaticChars: charsOf(e.semiStaticChars),
  dynamicChars: charsOf(e.dynamicChars),
});

const onePerInjection = (injections: Injection[]) => lastPerId(injections, (i) => i.id);

const sessionsOf = (injections: Injection[]): InjectedSession[] =>
  merged(injections.map(({ id: _, ...session }) => session));

export const injectedSessionsOf = (events: LoggedEvent[]): InjectedSession[] =>
  sessionsOf(
    onePerInjection(events.filter((e) => e.type === "context_injected").map(injectionOf))
  );

export const contextInjectionsTable: SilverTable<Injection[], InjectedSession[]> = {
  name: "context-injections",
  summary: "The context PAL injected into each session, in characters per tier",
  version: 3,
  window: "all",
  types: ["context_injected"],
  fromMonth: (events) => onePerInjection(events.map(injectionOf)),
  combine: (parts) => sessionsOf(parts.flat()),
  merge: (earlier, later) => onePerInjection([...earlier, ...later]),
};

export const injectedSessions = (asOf?: Date): InjectedSession[] =>
  readSilver(contextInjectionsTable, asOf);
