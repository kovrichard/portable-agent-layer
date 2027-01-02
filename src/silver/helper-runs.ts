import { EVENT_FIELDS } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";
import { firstPerId } from "./rows";
import { readSilver, type SilverTable } from "./silver";

export const helperRunsTable = eventsOfTypeTable({
  name: "helper-runs",
  summary:
    "Progress tree: every helper recorded on a piece of work, and the tokens of each subagent call",
  type: ["helper_run", "tool_call"],
  kept: ["session", "subagentTokens", ...EVENT_FIELDS.helper_run],
  where: ({ type, subagentTokens }) =>
    type === "helper_run" || typeof subagentTokens === "number",
});

interface HelperJob {
  id: string;
  job: string;
}

function jobIn({ id, type, job, tool, input }: LoggedEvent): HelperJob[] {
  const isSubagentCall = tool === "Agent" || tool === "Task";
  const described = isSubagentCall && (input as { description?: unknown })?.description;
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

/** Each recorded helper, with the tokens of the subagent call that had the same job in its session. */
export function helperRunsSince(since: Date): LoggedEvent[] {
  const events = eventsFrom(helperRunsTable, since);
  const jobs = readSilver(helperJobsTable, undefined, since);
  const keyOf = ({ id, session }: LoggedEvent) =>
    session && jobs.has(id) ? `${session}:${jobs.get(id)}` : id;
  const calls = events.filter(({ type }) => type === "tool_call");
  const tokensOf = new Map(calls.map((call) => [keyOf(call), call.subagentTokens]));

  return events
    .filter(({ type }) => type === "helper_run")
    .map((run) => ({ ...run, subagentTokens: tokensOf.get(keyOf(run)) }));
}
