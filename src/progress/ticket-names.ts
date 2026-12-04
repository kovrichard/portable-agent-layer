/**
 * How a ticket is named wherever it is listed: its title, or for a ticket filed
 * before titles existed, the start of its text.
 */

import { type Isc, parseIscs } from "./isc-line";
import { readProject } from "./projects";

const UNTITLED_LENGTH = 80;

export function ticketName(isc: Pick<Isc, "title" | "text">): string {
  if (isc.title) return isc.title;

  return isc.text.length > UNTITLED_LENGTH
    ? `${isc.text.slice(0, UNTITLED_LENGTH - 1)}…`
    : isc.text;
}

/** Every ticket of the project by id, and by each old number that names one ticket alone. */
export function ticketNames(project: string): Map<string, string> {
  const p = readProject(project);
  const tickets = parseIscs(`${p?.criteria ?? ""}\n${p?.changelog ?? ""}`);
  const names = new Map(tickets.map((isc) => [isc.id, ticketName(isc)]));

  for (const [old, renamed] of Object.entries(p?.oldIscNumbers ?? {})) {
    const name = renamed.length === 1 ? names.get(renamed[0]) : undefined;
    if (name && !names.has(old)) names.set(old, name);
  }

  return names;
}
