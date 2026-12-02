/**
 * Token usage per agent and per machine, read from the model-calls silver
 * table. Counted by the hour: a window's edge falls on the hour it cuts.
 */

import { AGENT_NAMES, labelOfRuntime } from "../../core/agent-registry";
import { costOfUsage } from "../../inference/models";
import type { ModelCallHour, PricedCalls } from "../../silver/model-calls";
import type { ProjectResolver } from "./project-resolver";
import type { AgentReport } from "./token-report";
import { usageTally } from "./usage-buckets";

export interface UsageFilter {
  project?: string;
  machine?: string;
}

export const hourStart = (hour: string) => `${hour}:00:00.000Z`;

/** Claude Code at its dated rates, opencode at the cost it recorded, anything else unpriced. */
export function costOfHour(hour: PricedCalls): number | null {
  if (hour.runtime === "opencode") return hour.recordedCost;

  if (hour.runtime !== "claude") return null;

  return costOfUsage(hour.model, hour.tokens, hourStart(hour.hour));
}

function report(
  label: string,
  hours: ModelCallHour[],
  now: Date,
  projectOf: ProjectResolver,
  project?: string
): AgentReport {
  const tally = usageTally(project, now);

  for (const hour of hours) {
    tally.record({
      ts: hourStart(hour.hour),
      model: hour.model,
      project: hour.project ?? projectOf(hour.cwd),
      tokens: hour.tokens,
      cost: costOfHour(hour),
      calls: hour.calls,
    });
  }

  return { label, usage: tally.usage };
}

function groupBy(hours: ModelCallHour[], keyOf: (hour: ModelCallHour) => string) {
  const groups = new Map<string, ModelCallHour[]>();

  for (const hour of hours) {
    const key = keyOf(hour);
    const group = groups.get(key) ?? [];
    group.push(hour);
    groups.set(key, group);
  }

  return groups;
}

const ofMachine = (hours: ModelCallHour[], machine?: string) =>
  machine ? hours.filter((hour) => hour.machine === machine) : hours;

const agentOrder = (runtime: string) => {
  const at = AGENT_NAMES.indexOf(runtime as (typeof AGENT_NAMES)[number]);

  return at === -1 ? AGENT_NAMES.length : at;
};

/** One report per agent that made a call, in the registry's order. */
export function usageByAgent(
  hours: ModelCallHour[],
  now: Date,
  projectOf: ProjectResolver,
  filter: UsageFilter = {}
): AgentReport[] {
  return [...groupBy(ofMachine(hours, filter.machine), (hour) => hour.runtime)]
    .sort(([a], [b]) => agentOrder(a) - agentOrder(b) || a.localeCompare(b))
    .map(([runtime, ofAgent]) =>
      report(labelOfRuntime(runtime), ofAgent, now, projectOf, filter.project)
    );
}

/** One report per machine, every agent on it together, named as the machine is named now. */
export function usageByMachine(
  hours: ModelCallHour[],
  now: Date,
  projectOf: ProjectResolver,
  nameOf: (machine: string) => string,
  filter: UsageFilter = {}
): AgentReport[] {
  return [...groupBy(ofMachine(hours, filter.machine), (hour) => hour.machine)]
    .map(([machine, onMachine]) =>
      report(nameOf(machine), onMachine, now, projectOf, filter.project)
    )
    .sort((a, b) => a.label.localeCompare(b.label));
}
