import { startSyncIfDue } from "../../hooks/lib/sync-trigger";
import { type ProjectProgress, saveProjectTickets } from "../../progress/projects";

export function saveTicketsAndSync(p: ProjectProgress): void {
  saveProjectTickets(p);
  startSyncIfDue("ticket");
}
