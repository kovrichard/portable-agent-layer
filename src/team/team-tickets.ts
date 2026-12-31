/**
 * Tickets shared with the team: this person's ticket events go up for the
 * projects their share rules name, and teammates' come back for the projects
 * here with the same repository. A ticket is matched by its normalized remote,
 * never by slug, since one repository can have a different slug on each machine.
 */

import type { LoggedEvent } from "../bronze/events";
import { logError } from "../core/log";
import { normalizeRemote } from "../core/remote";
import { type ShareSettings, sharingRule } from "../core/share-rules";
import { shareCandidates } from "../silver/share-candidates";
import { shareTexts } from "../silver/share-texts";
import { readTeamConfig } from "./config";
import { memberNames } from "./member-names";
import {
  appendTeamEvent,
  type HeldEvent,
  TeamPublishError,
  teamEvents,
} from "./team-bronze";

const TICKET = "ticket";

interface Where {
  team: string;
  member: string;
}

/** A ticket's state as a project's ticket log holds it. */
interface TicketState {
  at?: string;
  ticket: string;
  status: "open" | "done" | "retired";
  title?: string;
  text: string;
  since?: string;
  was?: string;
}

/** Teammates' states for one repository's tickets, as a project's tickets merge them. */
export interface SharedTickets {
  states: { state: TicketState; by: string }[];
  openedBy: ReadonlyMap<string, string>;
}

export interface TicketToShare {
  fields: Record<string, unknown>;
  content: { text: string; title?: string };
}

function contentOf(stored: string | undefined): TicketToShare["content"] | null {
  if (!stored) return null;

  try {
    const { text, title } = JSON.parse(stored) as { text?: unknown; title?: unknown };
    if (typeof text !== "string") return null;

    return typeof title === "string" ? { text, title } : { text };
  } catch {
    return null;
  }
}

/**
 * The ticket events the rules let go, decided by the ticket's own project and
 * its repository, not by the folder the ticket was filed from. An idea stays
 * private: it goes to the team only once promoted to an open ticket.
 */
export function ticketsToShare(
  events: LoggedEvent[],
  texts: ReadonlyMap<string, string>,
  settings: ShareSettings,
  remoteOf: (project: string) => string | null,
  published: ReadonlySet<string>
): TicketToShare[] {
  return events.flatMap((event) => {
    const project = event.iscProject;
    const shareable =
      event.type === TICKET &&
      typeof project === "string" &&
      event.status !== "idea" &&
      !published.has(event.id);
    if (!shareable) return [];
    const raw = remoteOf(project);
    const remote = raw ? normalizeRemote(raw) : null;
    const content = contentOf(texts.get(event.id));
    const allowed = sharingRule({ type: TICKET, project }, remote, settings) !== null;
    if (!remote || !content || !allowed) return [];
    const { ticket, status, at, since, was } = event;

    return [
      {
        fields: {
          bronzeId: event.id,
          remote,
          ticket,
          status,
          at,
          since,
          ...(was ? { was } : {}),
        },
        content,
      },
    ];
  });
}

const ticketEventsOf = (home: string, team: string) => teamEvents(home, team, [TICKET]);

/** When publishing to `team` was last turned on, or null while it is off. */
export function publishingSince(switches: LoggedEvent[], team: string): Date | null {
  const last = switches
    .filter((e) => e.team === team && (e.action === "enabled" || e.action === "disabled"))
    .at(-1);

  return last?.action === "enabled" ? new Date(last.ts) : null;
}

export interface Published {
  published: number;
  refused: number;
}

/**
 * Copies this person's ticket events written since `since` into their team
 * stream, each once. One holding a credential is refused, and the refusal is audited.
 */
export function publishTickets(
  home: string,
  where: Where,
  since: Date,
  settings: ShareSettings,
  remoteOf: (project: string) => string | null
): Published {
  const due = ticketsToShare(
    shareCandidates(since),
    shareTexts(since),
    settings,
    remoteOf,
    publishedTicketEvents(home, where)
  );
  const refused = due.filter((ticket) => !published(home, where, ticket)).length;

  return { published: due.length - refused, refused };
}

function published(home: string, where: Where, ticket: TicketToShare): boolean {
  try {
    appendTeamEvent(home, where, TICKET, ticket.fields, ticket.content);

    return true;
  } catch (err) {
    if (err instanceof TeamPublishError) return false;
    throw err;
  }
}

/** The bronze ids of the ticket events this person already published, from any machine. */
export function publishedTicketEvents(home: string, where: Where): Set<string> {
  return new Set(
    ticketEventsOf(home, where.team)
      .filter((e) => e.member === where.member)
      .map((e) => e.fields.bronzeId)
      .filter((id): id is string => typeof id === "string")
  );
}

function stateOf(event: HeldEvent): TicketState {
  const { at, ticket, status, since, was } = event.fields as Record<string, string>;
  const { text, title } = (event.content ?? {}) as { text?: string; title?: string };

  return {
    at,
    ticket,
    status: status as TicketState["status"],
    title,
    text: text ?? "",
    since,
    was,
  };
}

/** The first member to write each ticket. */
function openers(events: HeldEvent[]): Map<string, string> {
  const first = new Map<string, HeldEvent>();

  for (const event of events) {
    const ticket = String(event.fields.ticket);
    const held = first.get(ticket);
    if (!held || String(event.fields.at) < String(held.fields.at))
      first.set(ticket, event);
  }

  return new Map([...first].map(([ticket, event]) => [ticket, event.member]));
}

/** Teammates' states for the tickets of the repository at `remote`, each with who wrote it. */
export function sharedTicketsFor(
  home: string,
  where: Where,
  remote: string
): SharedTickets {
  const repository = normalizeRemote(remote);
  const events = ticketEventsOf(home, where.team).filter(
    (e) => e.fields.remote === repository && typeof e.fields.ticket === "string"
  );
  const names = memberNames(home, where.team);
  const nameOf = (member: string) => names.get(member) ?? member.slice(0, 8);
  const openedBy = new Map(
    [...openers(events)]
      .filter(([, member]) => member !== where.member)
      .map(([ticket, member]) => [ticket, nameOf(member)])
  );

  return {
    states: events
      .filter((e) => e.member !== where.member)
      .map((e) => ({ state: stateOf(e), by: nameOf(e.member) })),
    openedBy,
  };
}

/**
 * Teammates' tickets for the repository at `remote`, or none outside a team.
 * A failure to read them leaves a project with its own tickets, never unreadable.
 */
export function teamTicketsAt(home: string, remote: string): SharedTickets | undefined {
  const config = readTeamConfig(home);
  if (!config?.member) return undefined;

  try {
    return sharedTicketsFor(home, { team: config.team, member: config.member }, remote);
  } catch (err) {
    logError("team:tickets", err);

    return undefined;
  }
}
