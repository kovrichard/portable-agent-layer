import { localDays } from "../../../core/wall-clock";
import type { ModelCallHour } from "../../../silver/model-calls";
import type { TurnCalls } from "../../../silver/turn-costs";
import { costOfHour, hourStart } from "../silver-usage";

export interface Entry {
  label: string;
  cost: number;
  unpriced: number;
}

export interface Leaderboards {
  projects: Entry[];
  sessions: Entry[];
  days: Entry[];
  turns: Entry[];
}

const TOP = 5;

const mostExpensive = (entries: Entry[]) =>
  entries.sort((a, b) => b.cost - a.cost || a.label.localeCompare(b.label)).slice(0, TOP);

type DayOf = (ts: string) => string;

/** Thousands of hourly rows share a few hundred hours: each is dated once, in the timezone set now. */
function dayReader(): DayOf {
  const dayAt = localDays();
  const days = new Map<string, string>();

  return (ts) => {
    const day = days.get(ts) ?? dayAt(new Date(ts));
    days.set(ts, day);

    return day;
  };
}

function board(
  hours: ModelCallHour[],
  labelOf: (hour: ModelCallHour) => string
): Entry[] {
  const entries = new Map<string, Entry>();

  for (const hour of hours) {
    const label = labelOf(hour);
    const entry = entries.get(label) ?? { label, cost: 0, unpriced: 0 };
    entries.set(label, entry);
    const price = costOfHour(hour);
    if (price === null) entry.unpriced += hour.calls;
    else entry.cost += price;
  }

  return mostExpensive([...entries.values()]);
}

const projectOf = (hour: ModelCallHour) => hour.project ?? "no project";

function busiestProject(own: ModelCallHour[]): string {
  const calls = new Map<string, number>();

  for (const hour of own) {
    if (hour.project !== null)
      calls.set(hour.project, (calls.get(hour.project) ?? 0) + hour.calls);
  }

  const [top] = [...calls].sort(([a, m], [b, n]) => n - m || a.localeCompare(b));

  return top?.[0] ?? "no project";
}

/** A session is named by the project most of its calls ran in, and the day it started. */
function sessionLabels(hours: ModelCallHour[], dayOf: DayOf): Map<string | null, string> {
  const bySession = new Map<string | null, ModelCallHour[]>();

  for (const hour of hours) {
    const own = bySession.get(hour.session) ?? [];
    bySession.set(hour.session, own);
    own.push(hour);
  }

  return new Map(
    [...bySession].map(([session, own]) => {
      const first = own.map((h) => h.hour).sort()[0] ?? "";
      const id = session?.slice(0, 8) ?? "no session";

      return [session, `${id} (${busiestProject(own)}, ${dayOf(hourStart(first))})`];
    })
  );
}

/** A turn with any call PAL cannot price is left out rather than undercounted. */
export function turnCost(turn: TurnCalls): number | null {
  const prices = turn.calls.map(costOfHour);
  if (prices.length === 0 || prices.includes(null)) return null;

  return prices.reduce<number>((sum, p) => sum + (p ?? 0), 0);
}

function turnBoard(turns: TurnCalls[], dayOf: DayOf): Entry[] {
  const whereAndWhen = (turn: TurnCalls) =>
    turn.project === null ? dayOf(turn.ts) : `${dayOf(turn.ts)}, ${turn.project}`;

  return mostExpensive(
    turns.flatMap((turn) => {
      const cost = turnCost(turn);

      return cost === null ? [] : [{ label: whereAndWhen(turn), cost, unpriced: 0 }];
    })
  );
}

/** Every model call counts, PAL's own spawns included; its inference_call twins never do. */
export function leaderboards(hours: ModelCallHour[], turns: TurnCalls[]): Leaderboards {
  const dayOf = dayReader();
  const sessions = sessionLabels(hours, dayOf);

  return {
    projects: board(hours, projectOf),
    sessions: board(hours, (hour) => String(sessions.get(hour.session))),
    days: board(hours, (hour) => dayOf(hourStart(hour.hour))),
    turns: turnBoard(turns, dayOf),
  };
}
