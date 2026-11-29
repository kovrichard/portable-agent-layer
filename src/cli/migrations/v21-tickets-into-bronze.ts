import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { storeLocation } from "../../bronze/bronze";
import { loggedEventIds } from "../../bronze/events";
import {
  adoptTicketLog,
  projectsWithTicketLogs,
  unrecordedTicketLines,
} from "../../progress/ticket-replay";
import type { Migration, MigrationResult } from "./migration";

/** Until the owner moves the stores into records/, install must not start that folder. */
const recordsLayoutAdopted = () => existsSync(dirname(storeLocation("events")));

function unrecorded(): { project: string; lines: number }[] {
  if (!recordsLayoutAdopted()) return [];
  const known = loggedEventIds();

  return projectsWithTicketLogs()
    .map((project) => ({ project, lines: unrecordedTicketLines(project, known).length }))
    .filter((p) => p.lines > 0);
}

export const v21TicketsIntoBronze: Migration = {
  id: "v21-tickets-into-bronze",
  description:
    "Record every project's ticket log in bronze, so tickets.jsonl can be rebuilt from it",

  check() {
    const pending = unrecorded();
    const lines = pending.reduce((sum, p) => sum + p.lines, 0);

    return {
      pending: pending.length > 0,
      detail:
        lines > 0
          ? `${lines} ticket line(s) in ${pending.length} project(s) with no event`
          : undefined,
    };
  },

  run(dryRun = false): MigrationResult {
    const pending = unrecorded();
    const known = dryRun || pending.length === 0 ? new Set<string>() : loggedEventIds();

    return {
      migrated: pending.length,
      skipped: 0,
      results: pending.map(({ project, lines }) =>
        dryRun
          ? `${project}: would record ${lines} ticket line(s)`
          : `${project}: recorded ${adoptTicketLog(project, known)} ticket line(s)`
      ),
    };
  },
};
