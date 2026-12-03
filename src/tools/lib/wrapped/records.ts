import type { LoggedEvent } from "../../../bronze/events";
import { localDay } from "../../../core/wall-clock";
import { isUserActivity } from "../../../silver/project-activity";
import type { TurnCalls } from "../../../silver/turn-costs";
import { turnCost } from "../cost/leaderboards";
import { dayOf, daysBetween, numberOf, ofType } from "./year";

export interface Best {
  value: number;
  label: string;
}

export interface WrappedRecords {
  projectsRegisteredInADay: Best | null;
  commitsInADay: Best | null;
  longestProject: Best | null;
  longestStreak: Best | null;
  longestAgentRun: Best | null;
  mostExpensiveTurn: Best | null;
  biggestToolBurst: Best | null;
}

function best(candidates: Best[]): Best | null {
  return candidates.reduce<Best | null>(
    (top, c) => (top === null || c.value > top.value ? c : top),
    null
  );
}

function countBy(events: LoggedEvent[], keyOf: (e: LoggedEvent) => string): Best[] {
  const counts = new Map<string, number>();

  for (const e of events) counts.set(keyOf(e), (counts.get(keyOf(e)) ?? 0) + 1);

  return [...counts].map(([label, value]) => ({ label, value }));
}

function longestProject(events: LoggedEvent[]): Best | null {
  const daysOf = new Map<string, string[]>();

  for (const e of events) {
    if (e.project === null) continue;
    const days = daysOf.get(e.project) ?? [];
    days.push(dayOf(e));
    daysOf.set(e.project, days);
  }

  return best(
    [...daysOf].map(([project, days]) => {
      const [first, ...rest] = days.sort();

      return { label: project, value: daysBetween(first, rest.at(-1) ?? first) + 1 };
    })
  );
}

function longestStreak(events: LoggedEvent[]): Best | null {
  const days = [...new Set(events.filter(isUserActivity).map(dayOf))].sort();
  const runs: Best[] = [];
  let start = 0;

  for (let i = 1; i <= days.length; i++) {
    if (i < days.length && daysBetween(days[i - 1], days[i]) === 1) continue;
    runs.push({ value: i - start, label: `${days[start]} → ${days[i - 1]}` });
    start = i;
  }

  return best(runs);
}

function longestAgentRun(events: LoggedEvent[]): Best | null {
  return best(
    ofType(events, "reply").flatMap((e) => {
      const sec = numberOf(e.latencySec);

      return sec === null ? [] : [{ value: sec, label: dayOf(e) }];
    })
  );
}

const whereAndWhen = (turn: TurnCalls) => {
  const day = localDay(new Date(turn.ts));

  return turn.project === null ? day : `${day}, ${turn.project}`;
};

/** A turn with any call PAL cannot price is left out rather than undercounted. */
function mostExpensiveTurn(turns: TurnCalls[]): Best | null {
  return best(
    turns.flatMap((turn) => {
      const cost = turnCost(turn);

      return cost === null ? [] : [{ value: cost, label: whereAndWhen(turn) }];
    })
  );
}

function biggestToolBurst(turns: TurnCalls[]): Best | null {
  return best(
    turns
      .filter((turn) => turn.tools > 0)
      .map((turn) => ({ value: turn.tools, label: whereAndWhen(turn) }))
  );
}

export function wrappedRecords(
  events: LoggedEvent[],
  spans: TurnCalls[]
): WrappedRecords {
  const registered = ofType(events, "project").filter((e) => e.change === "registered");

  return {
    projectsRegisteredInADay: best(countBy(registered, dayOf)),
    commitsInADay: best(countBy(ofType(events, "commit"), dayOf)),
    longestProject: longestProject(events),
    longestStreak: longestStreak(events),
    longestAgentRun: longestAgentRun(events),
    mostExpensiveTurn: mostExpensiveTurn(spans),
    biggestToolBurst: biggestToolBurst(spans),
  };
}
