import {
  adoptTicketLog,
  checkTicketLog,
  rebuildTicketLog,
  TicketLogLossError,
} from "../../progress/ticket-replay";
import { group, leaf } from "../lib/command";
import { fail, ok, requireProject } from "./project-io";

async function cmdCheck(name: string): Promise<undefined> {
  requireProject(name);
  const { missingInBronze, missingInLog } = await checkTicketLog(name);
  ok({
    name,
    inStep: missingInBronze.length === 0 && missingInLog.length === 0,
    missingInBronze: missingInBronze.length,
    missingInLog: missingInLog.length,
  });
}

async function cmdRebuild(name: string): Promise<undefined> {
  requireProject(name);

  try {
    ok({ name, rebuilt: await rebuildTicketLog(name) });
  } catch (err) {
    if (err instanceof TicketLogLossError) fail(err.message);
    throw err;
  }
}

export const ticketLogCommands = {
  "ticket-log": group({
    summary: "A project's ticket log, kept as events in bronze",
    details:
      "Every line of <project>/tickets.jsonl is also a ticket event in bronze, so the log can be rebuilt by replaying bronze. check compares the two, adopt records the lines bronze lacks, and rebuild rewrites the log from bronze.",
    commands: {
      check: leaf({
        summary: "Compare the ticket log with bronze",
        args: "<name>",
        run: ({ positionals }) => cmdCheck(positionals[0]),
      }),
      adopt: leaf({
        summary: "Record the log's lines that bronze lacks (the log wins)",
        args: "<name>",
        run: ({ positionals }) => {
          requireProject(positionals[0]);
          ok({ name: positionals[0], recorded: adoptTicketLog(positionals[0]) });
        },
      }),
      rebuild: leaf({
        summary:
          "Rewrite the log from bronze (bronze wins); refused while it would lose a line",
        args: "<name>",
        run: ({ positionals }) => cmdRebuild(positionals[0]),
      }),
    },
  }),
};
