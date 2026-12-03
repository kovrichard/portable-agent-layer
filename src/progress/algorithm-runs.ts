/**
 * ALGORITHM runs in shadow mode: the stop records each run's turns and verdict,
 * a reflection records itself, and nothing is warned, injected or blocked.
 */

import { appendEvent, logQuietly } from "../bronze/events";
import { extractContent, type Message } from "../bronze/transcript";
import { sessionDir } from "../core/session-dir";
import { lastTurnIdOf } from "../opinions/interaction";
import { algorithmRunsSince } from "../silver/algorithm-runs";
import { type RunChecks, runChecks } from "./algorithm-run-checks";
import {
  type AlgorithmTurnFacts,
  algorithmTurnFacts,
  phasesIn,
} from "./algorithm-run-facts";
import {
  cachedState,
  type PlannedEvent,
  type RunEvent,
  type RunState,
  replayRuns,
  stopEvents,
} from "./algorithm-run-replay";
import { turnTools } from "./algorithm-run-tools";
import { progressSession } from "./progress-session";
import { activePath, readTree, scopeOf } from "./progress-tree";

export type TurnSource = "transcript" | "final-reply";

const REPLAY_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The runs open and the reflections pending, replayed from the last 30 days of run events. */
export function loadRunState(now: Date = new Date()): RunState {
  const since = new Date(now.getTime() - REPLAY_DAYS * DAY_MS);
  const events = algorithmRunsSince(since) as unknown as RunEvent[];

  return cachedState(replayRuns(events), now);
}

function activeNodeOf(session: string): string | null {
  const tree = readTree(scopeOf(sessionDir()), undefined, progressSession(session));

  return activePath(tree).at(-1)?.id ?? null;
}

function recordRunEvents(planned: PlannedEvent[], session: string, now: Date): void {
  const ts = now.toISOString();

  for (const { id, fields } of planned)
    appendEvent("algorithm_run", fields, { id, ts, session });
}

/** The assistant texts after the turn's prompt, in order. */
export function turnTexts(messages: Message[]): string[] {
  const prompt = messages.findLastIndex((m) => m.role === "user");

  return messages
    .slice(prompt + 1)
    .filter((m) => m.role === "assistant")
    .map(extractContent);
}

export type TurnLines = () => readonly string[] | null;

const NO_TURN_LINES: TurnLines = () => null;

function checksOf(
  facts: AlgorithmTurnFacts | null,
  texts: string[],
  turnLines: TurnLines
): RunChecks | null {
  if (!facts) return null;
  const lines = turnLines();

  return runChecks(texts, lines ? turnTools(lines) : null);
}

export function recordAlgorithmTurn(
  session: string,
  texts: string[],
  source: TurnSource,
  now: Date = new Date(),
  turnLines: TurnLines = NO_TURN_LINES
): void {
  const facts = algorithmTurnFacts(texts);
  const turn = lastTurnIdOf(session);
  if (!facts && !turn) return;
  const state = loadRunState(now);
  const reflected = Object.hasOwn(state.pending, String(turn));
  if (!facts && !reflected) return;
  const node = activeNodeOf(session);
  const planned = stopEvents({
    facts,
    checks: checksOf(facts, texts, turnLines),
    phases: phasesIn(texts),
    node,
    turn,
    reflected,
    open: node ? state.open[node] : undefined,
    newRun: crypto.randomUUID(),
    source,
  });
  recordRunEvents(planned, session, now);
}

export function recordAlgorithmTurnQuietly(
  session: string | undefined,
  texts: string[],
  source: TurnSource,
  turnLines: TurnLines = NO_TURN_LINES
): void {
  if (!session) return;
  logQuietly("algorithm_run", () =>
    recordAlgorithmTurn(session, texts, source, new Date(), turnLines)
  );
}

export function recordAlgorithmReflection(
  session: string | undefined = progressSession(),
  now: Date = new Date()
): void {
  if (!session) return;
  const turn = lastTurnIdOf(session);
  if (!turn) return;
  const reflected: PlannedEvent = {
    fields: { change: "reflected", node: activeNodeOf(session), turn, mode: "shadow" },
  };
  recordRunEvents([reflected], session, now);
}

export function recordAlgorithmReflectionQuietly(): void {
  logQuietly("algorithm_run", () => recordAlgorithmReflection());
}
