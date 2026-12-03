import { UnknownMachineError } from "../silver/machines";
import { leaf, runCommand, UsageError } from "../tools/lib/command";
import { scriptArgs } from "../tools/lib/script-args";
import { collectUsage } from "../tools/token-cost";
import { createStyle } from "./ui/style";
import { renderUsage } from "./usage-render";

function usageOf(project?: string, machine?: string) {
  try {
    return collectUsage(project, machine);
  } catch (err) {
    if (err instanceof UnknownMachineError) throw new UsageError(err.message);
    throw err;
  }
}

function printUsage(project?: string, machine?: string): undefined {
  for (const line of renderUsage(createStyle(), usageOf(project, machine)))
    console.log(line);
}

export const usageCommand = leaf({
  summary: "Summarize every agent's token usage and cost for today, 7 and 30 days",
  options: {
    project: {
      type: "string",
      value: "<name>",
      description: "Only sessions of this project",
    },
    machine: {
      type: "string",
      value: "<name>",
      description: "Only calls made on this synced machine (see pal cli machine list)",
    },
  },
  run: ({ values }) => printUsage(values.project, values.machine),
});

if (import.meta.main)
  process.exit(await runCommand(usageCommand, scriptArgs(), ["pal", "cli", "usage"]));
