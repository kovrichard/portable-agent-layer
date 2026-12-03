/**
 * Summarize token usage and estimated cost: every agent's model calls from
 * silver, PAL's inference log, and rtk's savings.
 */

import { spawnSync } from "node:child_process";
import { AGENT_REGISTRY, type AgentName } from "../core/agent-registry";
import { shortId } from "../core/identity-store";
import { readBindings } from "../core/project-bindings";
import { findBinaryOnPath } from "../core/which";
import { readAllProjects } from "../progress/projects";
import { knownMachines, type MachineName, machineNamed } from "../silver/machines";
import { modelCallHours } from "../silver/model-calls";
import { palInferenceCalls } from "../silver/pal-inference";
import { projectResolver } from "./lib/project-resolver";
import { type UsageFilter, usageByAgent, usageByMachine } from "./lib/silver-usage";
import { parseRtkSummary, type RtkGain, type UsageData } from "./lib/token-report";
import { readPalInference } from "./lib/usage-buckets";

const UNTRACKED_AGENTS: AgentName[] = ["cursor", "antigravity"];

function installedUntracked(tracked: string[]): string[] {
  return UNTRACKED_AGENTS.filter((agent) =>
    findBinaryOnPath(AGENT_REGISTRY[agent].binary)
  )
    .map((agent) => AGENT_REGISTRY[agent].label)
    .filter((label) => !tracked.includes(label));
}

function rtkGain(): RtkGain {
  const rtk = findBinaryOnPath("rtk");
  if (!rtk) return { installed: false, summary: null };
  const result = spawnSync(rtk, ["gain", "--format", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });

  return {
    installed: true,
    summary: parseRtkSummary(result.status, result.stdout ?? ""),
  };
}

const nameIn = (machines: MachineName[]) => (id: string) =>
  machines.find((m) => m.machineId === id)?.label ?? shortId(id);

export function collectUsage(project?: string, machineName?: string): UsageData {
  const machines = knownMachines();
  const filter: UsageFilter = {
    project,
    machine: machineName ? machineNamed(machineName, machines) : undefined,
  };
  const hours = modelCallHours();
  const projectOf = projectResolver(readAllProjects(), readBindings());
  const now = new Date();
  const agents = usageByAgent(hours, now, projectOf, filter);

  return {
    agents,
    machines: usageByMachine(hours, now, projectOf, nameIn(machines), filter),
    pal: readPalInference(palInferenceCalls()),
    rtk: rtkGain(),
    untracked: installedUntracked(agents.map((agent) => agent.label)),
  };
}
