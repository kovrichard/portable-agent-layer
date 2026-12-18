/**
 * Every line of a project's ticket log is also a `ticket` event in bronze, its
 * text in the event-text store, so the log can be rebuilt by replaying bronze.
 * An event's id is a hash of the project and the line: the same line recorded
 * twice, on one machine or two, is one event.
 */

import { createHash } from "node:crypto";
import { appendEvent } from "../bronze/events";

export function ticketEventId(project: string, line: string): string {
  const hex = createHash("sha256").update(`${project}\n${line}`).digest("hex");

  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join("-");
}

function parsedLine(line: string): Record<string, unknown> | null {
  try {
    return JSON.parse(line) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** A line that is not JSON is no ticket state, so it is left out of bronze. */
export function recordTicketLine(project: string, line: string): void {
  const parsed = parsedLine(line);
  if (!parsed) return;
  const { text, title, ...fields } = parsed;
  appendEvent(
    "ticket",
    { iscProject: project, ...fields },
    {
      id: ticketEventId(project, line),
      project,
      content: { text, ...(title ? { title } : {}) },
    }
  );
}
