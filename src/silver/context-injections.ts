import type { LoggedEvent } from "../bronze/events";
import { lastPerId } from "./rows";
import { readSilver, type SilverTable } from "./silver";

/** Chars PAL itself put in, without the opinions the user saved. */
interface BesidesRules {
  all: number;
  reminder: number;
}

/** What PAL injected into one session at its start, every injection after a compaction added. */
export interface InjectedSession {
  session: string;
  machine: string;
  since: string;
  instructionsChars: number;
  semiStaticChars: number;
  dynamicChars: number;
  /** Of the first injection alone. */
  besidesRules: BesidesRules;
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
    besidesRules: first.besidesRules,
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

/** An event from before the rules were recorded counts them, at most 1,600 chars then, as PAL's own. */
const besidesRules = (e: LoggedEvent): BesidesRules => ({
  all:
    charsOf(e.instructionsChars) +
    charsOf(e.semiStaticChars) +
    charsOf(e.dynamicChars) -
    charsOf(e.rulesChars),
  reminder: charsOf(e.dynamicChars) - charsOf(e.reminderRulesChars),
});

/** An injection with no session counts as a session of its own. */
const injectionOf = (e: LoggedEvent): Injection => ({
  id: e.id,
  session: e.session ?? e.id,
  machine: e.machine,
  since: e.ts,
  instructionsChars: charsOf(e.instructionsChars),
  semiStaticChars: charsOf(e.semiStaticChars),
  dynamicChars: charsOf(e.dynamicChars),
  besidesRules: besidesRules(e),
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
  version: 5,
  window: "all",
  types: ["context_injected"],
  fromMonth: (events) => onePerInjection(events.map(injectionOf)),
  combine: (parts) => sessionsOf(parts.flat()),
  merge: (earlier, later) => onePerInjection([...earlier, ...later]),
};

export const injectedSessions = (asOf?: Date): InjectedSession[] =>
  readSilver(contextInjectionsTable, asOf);

/** Null while no session start is recorded. */
export function newestStartBesidesRules(): BesidesRules | null {
  const sessions = injectedSessions();
  if (sessions.length === 0) return null;

  return sessions.reduce((a, b) => (b.since > a.since ? b : a)).besidesRules;
}
