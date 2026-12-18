/**
 * `team share preview`: the tickets publishing would have sent over a past
 * window, decided by the same `ticketsToShare` that publishing runs.
 */

import type { LoggedEvent } from "../bronze/events";
import type { ShareSettings } from "../core/share-rules";
import { secretsIn } from "./secret-scan";
import { type TicketToShare, ticketsToShare } from "./team-tickets";

interface Latest {
  day: string;
  project: string;
  ticket: string;
  status: string;
  title: string;
}

export interface TicketPreview {
  shared: { project: string; tickets: number }[];
  kept: string[];
  refused: { project: string; ticket: string; title: string; kinds: string[] }[];
  latest: Latest[];
}

const LATEST = 10;

const titleOf = ({ content }: TicketToShare) =>
  content.title ?? content.text.split("\n")[0].slice(0, 80);

const kindsIn = (ticket: TicketToShare) =>
  secretsIn(JSON.stringify({ fields: ticket.fields, content: ticket.content }));

function ticketsPerProject(latest: Latest[]): TicketPreview["shared"] {
  const counts = new Map<string, number>();

  for (const { project } of latest) counts.set(project, (counts.get(project) ?? 0) + 1);

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([project, tickets]) => ({ project, tickets }));
}

interface Due {
  ticket: TicketToShare;
  project: string;
  day: string;
}

/** Each ticket once, in its last state, newest first. */
function lastStates(due: Due[]): Latest[] {
  const byTicket = new Map<string, Latest>();

  for (const { ticket, project, day } of due)
    byTicket.set(`${project}\u0000${ticket.fields.ticket}`, {
      day,
      project,
      ticket: String(ticket.fields.ticket),
      status: String(ticket.fields.status),
      title: titleOf(ticket),
    });

  return [...byTicket.values()].sort((a, b) => b.day.localeCompare(a.day));
}

export function previewTickets(
  events: LoggedEvent[],
  texts: ReadonlyMap<string, string>,
  settings: ShareSettings,
  remoteOf: (project: string) => string | null
): TicketPreview {
  const byId = new Map(events.map((e) => [e.id, e]));
  const due = ticketsToShare(events, texts, settings, remoteOf, new Set()).map(
    (ticket): Due => {
      const event = byId.get(String(ticket.fields.bronzeId));

      return {
        ticket,
        project: String(event?.iscProject),
        day: String(event?.at ?? event?.ts).slice(0, 10),
      };
    }
  );
  const clean = due.filter(({ ticket }) => kindsIn(ticket).length === 0);
  const latest = lastStates(clean);
  const sharedProjects = new Set(due.map((d) => d.project));
  const kept = new Set(
    events
      .map((e) => e.iscProject)
      .filter((p): p is string => typeof p === "string" && !sharedProjects.has(p))
  );

  return {
    shared: ticketsPerProject(latest),
    kept: [...kept].sort(),
    refused: due
      .filter(({ ticket }) => kindsIn(ticket).length > 0)
      .map(({ ticket, project }) => ({
        project,
        ticket: String(ticket.fields.ticket),
        title: titleOf(ticket),
        kinds: kindsIn(ticket),
      })),
    latest: latest.slice(0, LATEST),
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function sharedLines(p: TicketPreview): string[] {
  const width = Math.max(...p.shared.map((s) => s.project.length));
  const digits = String(Math.max(...p.shared.map((s) => s.tickets))).length;

  return p.shared.map(
    (s) =>
      `  ${s.project.padEnd(width)}  ${String(s.tickets).padStart(digits)} ${s.tickets === 1 ? "ticket" : "tickets"}`
  );
}

function keptLines(p: TicketPreview): string[] {
  if (p.kept.length === 0) return [];
  const named = p.kept.slice(0, 5).join(", ");
  const more = p.kept.length > 5 ? `, and ${p.kept.length - 5} more` : "";

  return [
    "",
    `Kept private: tickets of ${plural(p.kept.length, "other project")} (${named}${more}).`,
  ];
}

function credentialLines(p: TicketPreview): string[] {
  if (p.refused.length === 0)
    return [
      "",
      "Passwords, API keys and tokens: none found. A ticket holding one is never uploaded.",
    ];

  const which = p.refused.length === 1 ? "which is" : "which are";

  return [
    "",
    `Passwords, API keys and tokens: found in ${plural(p.refused.length, "ticket")}, ${which} never uploaded:`,
    ...p.refused.map(
      (r) => `  ${r.project} ${r.ticket} (${r.kinds.join(", ")}): ${r.title}`
    ),
  ];
}

function latestLines(p: TicketPreview): string[] {
  if (p.latest.length === 0) return [];
  const widest = (pick: (l: Latest) => string) =>
    Math.max(...p.latest.map((l) => pick(l).length));
  const [project, ticket, status] = [
    widest((l) => l.project),
    widest((l) => l.ticket),
    widest((l) => l.status),
  ];

  return [
    "",
    "Latest tickets the team would have received:",
    ...p.latest.map(
      (l) =>
        `  ${l.day}  ${l.project.padEnd(project)}  ${l.ticket.padEnd(ticket)}  ${l.status.padEnd(status)}  ${l.title}`
    ),
  ];
}

/** The preview as sections a person reads top to bottom. */
export function previewLines(p: TicketPreview, days: number): string[] {
  const window = `If sharing had been on for the last ${plural(days, "day")}, the team would have received`;
  const head =
    p.shared.length === 0
      ? [`${window} no tickets.`]
      : [`${window}:`, "", ...sharedLines(p)];

  return [...head, ...keptLines(p), ...credentialLines(p), ...latestLines(p)];
}
