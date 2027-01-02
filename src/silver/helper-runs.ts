import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { exclusionsIn } from "../bronze/evidence";
import { eventsOfTypeTable } from "./events-of-type";
import { firstPerId } from "./rows";
import { readSilver, type SilverTable } from "./silver";

const startsSubagent = (tool: unknown) => tool === "Agent" || tool === "Task";

export const helperRunsTable = eventsOfTypeTable({
  name: "helper-runs",
  summary:
    "Progress tree: every helper recorded on a piece of work, every subagent call with its tokens, and every event forgotten",
  type: ["helper_run", "tool_call", "forgotten"],
  kept: [
    "session",
    "subagentTokens",
    ...EVENT_FIELDS.forgotten,
    ...EVENT_FIELDS.helper_run,
  ],
  where: ({ type, tool, outcome }) =>
    type !== "tool_call" || (startsSubagent(tool) && outcome === "ok"),
});

interface HelperJob {
  id: string;
  job: string;
}

function jobIn({ id, type, job, tool, input }: LoggedEvent): HelperJob[] {
  const described =
    startsSubagent(tool) && (input as { description?: unknown })?.description;
  const text = type === "helper_run" ? job : described;
  if (typeof text !== "string") return [];

  return [{ id, job: text.trim().replace(/\s+/g, " ").toLowerCase() }];
}

export const helperJobsTable: SilverTable<HelperJob[], Map<string, string>> = {
  name: "helper-jobs",
  summary:
    "The job of each recorded helper and of each subagent call, by event id: how the two are matched",
  version: 1,
  window: "all",
  source: "event-text",
  types: ["helper_run", "tool_call"],
  fromMonth: (rows) => firstPerId(rows.flatMap(jobIn)),
  combine: (parts) => new Map(parts.flat().map(({ id, job }) => [id, job])),
  merge: (earlier, later) => firstPerId([...earlier, ...later]),
};

/** The tokens of a helper, only when one call and one helper share a job in a session: with more, nothing says which was whose. */
function withTokens(
  runs: LoggedEvent[],
  calls: LoggedEvent[],
  jobOf: (event: LoggedEvent) => string
): LoggedEvent[] {
  const runsOf = Map.groupBy(runs, jobOf);
  const callsOf = Map.groupBy(calls, jobOf);

  return runs.map((run) => {
    const [call, ...others] = callsOf.get(jobOf(run)) ?? [];
    const isClear = others.length === 0 && runsOf.get(jobOf(run))?.length === 1;

    return { ...run, subagentTokens: isClear ? call?.subagentTokens : null };
  });
}

/** A helper recorded in rounds: its newest result with the most it found, so a clean re-check erases nothing. */
function asOneHelper(rounds: LoggedEvent[]): LoggedEvent {
  const most = (field: "found" | "serious") => {
    const counts = rounds.flatMap((round) => (round[field] as number | undefined) ?? []);

    return counts.length > 0 ? Math.max(...counts) : undefined;
  };

  return {
    ...(rounds.at(-1) as LoggedEvent),
    found: most("found"),
    serious: most("serious"),
  };
}

/** Every recorded helper, oldest first, one per role and job in a task, without the forgotten records. */
export function helperRuns(): LoggedEvent[] {
  const events = readSilver(helperRunsTable).sort((a, b) => a.ts.localeCompare(b.ts));
  const ofType = (type: string) => events.filter((event) => event.type === type);
  const jobs = readSilver(helperJobsTable);
  const forgotten = new Set(exclusionsIn(ofType("forgotten")).map(({ id }) => id));
  const identity = ({ id, role, task, session }: LoggedEvent) =>
    jobs.has(id) ? JSON.stringify([role, jobs.get(id), task ?? session]) : id;
  const jobInSession = ({ id, session }: LoggedEvent) =>
    session && jobs.has(id) ? JSON.stringify([session, jobs.get(id)]) : id;
  const records = ofType("helper_run").filter(({ id }) => !forgotten.has(id));
  const runs = [...Map.groupBy(records, identity).values()].map(asOneHelper);

  return withTokens(runs, ofType("tool_call"), jobInSession);
}
