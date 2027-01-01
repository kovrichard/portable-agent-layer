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
  /** All tiers of the first injection alone, without the opinions the user saved. */
  charsBesidesRules: number;
}

const charsOf = (value: unknown) => (typeof value === "number" ? value : 0);

function together(seen: InjectedSession, s: InjectedSession): InjectedSession {
  const first = seen.since < s.since ? seen : s;

  return {
    session: s.session,
    machine: seen.machine,
    since: first.since,
    instructionsChars: seen.instructionsChars + s.instructionsChars,
    semiStaticChars: seen.semiStaticChars + s.semiStaticChars,
    dynamicChars: seen.dynamicChars + s.dynamicChars,
    charsBesidesRules: first.charsBesidesRules,
  };
}

function merged(sessions: InjectedSession[]): InjectedSession[] {
  const bySession = new Map<string, InjectedSession>();

  for (const s of sessions) {
    const seen = bySession.get(s.session);
    bySession.set(s.session, seen === undefined ? { ...s } : together(seen, s));
  }

  return [...bySession.values()];
}

/** One injection, kept by its event so an injection logged twice counts once. */
interface Injection extends InjectedSession {
  id: string;
}

/** An event from before rulesChars was recorded counts the opinions, at most 1,600 chars then, as PAL's own. */
const besidesRules = (e: LoggedEvent): number =>
  charsOf(e.instructionsChars) +
  charsOf(e.semiStaticChars) +
  charsOf(e.dynamicChars) -
  charsOf(e.rulesChars);

/** An injection with no session counts as a session of its own. */
const injectionOf = (e: LoggedEvent): Injection => ({
  id: e.id,
  session: e.session ?? e.id,
  machine: e.machine,
  since: e.ts,
  instructionsChars: charsOf(e.instructionsChars),
  semiStaticChars: charsOf(e.semiStaticChars),
  dynamicChars: charsOf(e.dynamicChars),
  charsBesidesRules: besidesRules(e),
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
  version: 4,
  window: "all",
  types: ["context_injected"],
  fromMonth: (events) => onePerInjection(events.map(injectionOf)),
  combine: (parts) => sessionsOf(parts.flat()),
  merge: (earlier, later) => onePerInjection([...earlier, ...later]),
};

export const injectedSessions = (asOf?: Date): InjectedSession[] =>
  readSilver(contextInjectionsTable, asOf);

/** What PAL itself put in at the newest session's start, in chars; null while none is recorded. */
export function newestStartBesidesRules(): number | null {
  const sessions = injectedSessions();
  if (sessions.length === 0) return null;

  return sessions.reduce((a, b) => (b.since > a.since ? b : a)).charsBesidesRules;
}
