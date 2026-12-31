import { logCommitment } from "../../progress/commitment-events";
import { type Isc, iscLine, iscLineStart, parseIscs } from "../../progress/isc-line";
import {
  attachOnce,
  findNode,
  readTree,
  type ScopeTree,
  type WorkNode,
} from "../../progress/progress-tree";
import { type ProjectProgress, readProject } from "../../progress/projects";
import { nodesWorkingOn } from "../../progress/ticket-close-proposals";
import { findTicketId, shortTicketIds } from "../../progress/ticket-ids";
import { type Leaf, leaf, UsageError } from "../lib/command";
import {
  archiveLine,
  completeIsc,
  type IscMove,
  type IscSections,
  newIscId,
  promoteIsc,
  removeIscLine,
  reopenIsc,
  selectIscs,
} from "../lib/project-isc";
import { saveTicketsAndSync } from "../lib/save-tickets";
import { fail, iscIdArg, joined, nonBlank, ok, requireProject } from "./project-io";

// 2026-12-04: the maintainer's rule: a ticket title names it in listings, so it stays short enough to scan.
const MAX_TITLE_WORDS = 8;

function ticketTitle(raw: unknown): string {
  const title = typeof raw === "string" ? raw.trim().replaceAll(/\s+/g, " ") : "";
  if (!title) fail("add-isc needs --title: a name of at most 8 words");
  const words = title.split(" ").length;
  if (words > MAX_TITLE_WORDS)
    fail(`--title has ${words} words; a ticket title is at most ${MAX_TITLE_WORDS}`);

  return title;
}

function activeNodeOf(tree: ScopeTree): WorkNode {
  const active = tree.active ? tree.nodes.get(tree.active) : undefined;
  if (!active)
    fail(
      `No active progress node in ${tree.scope}; pass --attach-to <node>, or open or enter one first`
    );

  return active;
}

/** The node a new ticket belongs to: the one named by --attach-to, or the active one. */
function nodeToAttachTo(name: string, attachTo: unknown): WorkNode {
  const tree = readTree(name);

  if (attachTo === undefined) return activeNodeOf(tree);
  const id = typeof attachTo === "string" ? attachTo.trim() : "";
  if (!id) fail("--attach-to needs a progress node id");
  const node = findNode(tree, id);
  if (!node) fail(`No single progress node matches "${id}" in ${name}`);

  return node;
}

function announcement(idea: boolean, shown: string, title: string): string {
  return idea ? `💡 Idea #${shown} — ${title}` : `🎟️ ISC #${shown} — ${title}`;
}

function cmdAddIsc(
  name: string,
  rawTitle: unknown,
  text: string,
  attachTo: unknown,
  idea: boolean
): undefined {
  const title = ticketTitle(rawTitle);
  const body = nonBlank(text, "<text...>");
  const p = requireProject(name);
  const node = nodeToAttachTo(name, attachTo);
  const current = p.criteria ?? "";
  const id = newIscId(current, p.changelog ?? "");
  const newLine = iscLine({ id, title, text: body, status: idea ? "idea" : "open" });
  p.criteria = current ? `${current.trimEnd()}\n${newLine}` : newLine;
  saveTicketsAndSync(p);

  if (!idea) logCommitment(name, id, "opened", "cli");
  attachOnce(name, node, { kind: "isc", ref: id });
  const shown = shortTicketIds(ticketsOf(p).map((isc) => isc.id)).get(id) ?? id;
  ok({
    added: true,
    id,
    title,
    ...(idea && { idea: true }),
    progressNode: nodeLabel(node.title, node.id),
    announce: announcement(idea, shown, title),
    reminder:
      "Surface the `announce` line to the user verbatim, on its own line. Every ticket or idea you add MUST be announced with its marker, in any response mode — omitting it is a defect.",
  });
}

// An idea becomes an open ticket with the same id: the commitment starts here.
function cmdPromoteIsc(name: string, id: string): undefined {
  const p = requireProject(name);
  const move = promoteIsc(sectionsOf(p), id);
  if (!move.ok) fail(`${move.reason} in project "${name}"`);
  applyIscMove(p, move);
  logCommitment(name, id, "opened", "cli");
  ok({ promoted: true, id });
}

// Completing an ISC moves its line out of Criteria and into the dated Changelog
// archive, so Criteria stays exactly the open set and never re-bloats context.
function cmdCompleteIsc(name: string, id: string): undefined {
  const p = requireProject(name);
  const move = completeIsc(sectionsOf(p), id);
  if (!move.ok) fail(`${move.reason} in project "${name}"`);

  if (move.already) {
    ok({ checked: true, id, alreadyDone: true });

    return;
  }

  applyIscMove(p, move);
  logCommitment(name, id, "kept", "cli");
  ok({ checked: true, id, archived: true });
}

function sectionsOf(p: ProjectProgress): IscSections {
  return { criteria: p.criteria ?? "", changelog: p.changelog ?? "" };
}

function applyIscMove(p: ProjectProgress, move: IscMove & { ok: true }): void {
  p.criteria = move.criteria;
  p.changelog = move.changelog;
  saveTicketsAndSync(p);
}

// Reopening pulls the line back out of the Changelog (or legacy Criteria) into
// the open set.
function cmdReopenIsc(name: string, id: string): undefined {
  const p = requireProject(name);
  const move = reopenIsc(sectionsOf(p), id);
  if (!move.ok) fail(`${move.reason} in project "${name}"`);

  if (move.already) {
    ok({ checked: false, id, alreadyOpen: true });

    return;
  }

  applyIscMove(p, move);
  logCommitment(name, id, "reopened", "cli");
  ok({ checked: false, id });
}

interface IscListFlags {
  all?: boolean;
  closed?: boolean;
  retired?: boolean;
  ideas?: boolean;
}

function iscListFlag(flags: IscListFlags): Set<string> {
  const chosen = Object.entries(flags)
    .filter(([, on]) => on)
    .map(([flag]) => `--${flag}`);
  if (chosen.length > 1) {
    throw new UsageError(`${chosen.join(" and ")} cannot be combined; pick one`);
  }

  return new Set(chosen);
}

function cmdListIsc(name: string, flags: Set<string>): undefined {
  const p = requireProject(name);
  const tickets = ticketsOf(p);
  const shown = shortTicketIds(tickets.map((isc) => isc.id));
  const all = tickets.map((isc) => ({
    ...isc,
    shown: shown.get(isc.id) ?? isc.id,
    ...(p.ticketBylines?.[isc.id] && { by: p.ticketBylines[isc.id] }),
  }));
  const withStatus = (status: Isc["status"]) => all.filter((i) => i.status === status);
  const [open, done, retired, ideas] = [
    withStatus("open"),
    withStatus("done"),
    withStatus("retired"),
    withStatus("idea"),
  ];
  ok({
    name,
    total: open.length + done.length + retired.length,
    open: open.length,
    done: done.length,
    retired: retired.length,
    ideas: ideas.length,
    iscs: selectIscs(open, done, retired, flags, ideas),
  });
}

// show-isc prints one ISC's full text on demand — the "detail" counterpart to
// resume's titles. Scans Criteria (open + not-yet-archived) and Changelog.
function cmdShowIsc(name: string, id: string): undefined {
  const p = requireProject(name);
  const isc = [...parseIscs(p.criteria ?? ""), ...parseIscs(p.changelog ?? "")].find(
    (i) => i.id === id
  );
  if (!isc) fail(`ISC-${id} not found in project "${name}".`);
  const nodes = nodesWorkingOn(readTree(name), isc.id, p.oldIscNumbers);
  ok({
    progressNode: nodes[0] ? nodeLabel(nodes[0].title, nodes[0].node) : "none",
    name,
    id: isc.id,
    ...(isc.title && { title: isc.title }),
    status: isc.status,
    text: isc.text,
    nodes,
  });
}

function nodeLabel(title: string, id: string): string {
  return `${title} [${id}]`;
}

// A retired ISC stopped being valid; it moves to the Changelog as [~], so it keeps
// reserving its id and never reads as finished work.
function cmdRetireIsc(name: string, id: string, by: string | null): undefined {
  const p = requireProject(name);
  if (parseIscs(p.changelog ?? "").some((i) => i.id === id && i.status === "retired")) {
    ok({ retired: true, id, alreadyRetired: true });

    return;
  }

  const { line, rest } = removeIscLine(p.criteria ?? "", id);
  if (!line) fail(`ISC-${id} not found in project "${name}"`);
  const suffix = by ? ` (superseded by ISC-${by})` : "";
  p.criteria = rest;
  p.changelog = archiveLine(
    p.changelog,
    `${line.replace(/\[[ x?]\]/i, "[~]")}${suffix}`,
    "Retired"
  );
  saveTicketsAndSync(p);
  logCommitment(name, id, "dropped", "cli");
  ok({ retired: true, id, supersededBy: by, archived: true });
}

// Returns the previous text, because the ISA files keep no version history.
function cmdEditIsc(name: string, id: string, newText: string): undefined {
  const text = nonBlank(newText, "<text...>");
  const p = requireProject(name);
  const inCriteria = parseIscs(p.criteria ?? "").find((i) => i.id === id);
  const isc = inCriteria ?? parseIscs(p.changelog ?? "").find((i) => i.id === id);
  if (!isc) fail(`ISC-${id} not found in project "${name}".`);

  const start = iscLineStart(id);
  const rewrite = (section: string) =>
    section
      .split("\n")
      .map((l) => (start.test(l) ? iscLine({ ...isc, id, text }) : l))
      .join("\n");

  if (inCriteria) p.criteria = rewrite(p.criteria ?? "");
  else p.changelog = rewrite(p.changelog ?? "");
  saveTicketsAndSync(p);
  ok({
    edited: true,
    id,
    status: isc.status,
    previous: isc.text,
    text,
  });
}

const ticketsOf = (p: ProjectProgress): Isc[] => [
  ...parseIscs(p.criteria ?? ""),
  ...parseIscs(p.changelog ?? ""),
];

function refuseAmbiguousStart(p: ProjectProgress, id: string, ids: string[]): never {
  const tickets = ticketsOf(p);
  const shown = shortTicketIds(tickets.map((isc) => isc.id));
  const rows = ids.map((match) => {
    const title = tickets.find((isc) => isc.id === match)?.title ?? "";

    return `  ISC-${shown.get(match) ?? match} ${title}`.trimEnd();
  });
  fail(
    [`ISC-${id} is the start of ${ids.length} tickets; use a longer one:`, ...rows].join(
      "\n"
    )
  );
}

/** An id, an old number it was imported as, or the start of one id; a start or number naming two is refused. */
function currentTicketId(p: ProjectProgress, id: string): string {
  const ids = ticketsOf(p).map((isc) => isc.id);
  if (ids.includes(id)) return id;
  const renamed = p.oldIscNumbers?.[id] ?? [];

  if (renamed.length > 1) {
    const named = renamed.map((ticket) => `ISC-${ticket}`).join(", ");
    fail(
      `ISC-${id} named ${renamed.length} different tickets; they are now ${named}. Use one of those.`
    );
  }

  if (renamed[0]) return renamed[0];
  const found = findTicketId(ids, id);

  if ("ambiguous" in found) refuseAmbiguousStart(p, id, found.ambiguous);

  return "id" in found ? found.id : id;
}

function ticketArg(name: string, value: string | undefined, label: string): string {
  const id = iscIdArg(value, label);
  const p = readProject(name);

  return p ? currentTicketId(p, id) : id;
}

function iscLeaf(summary: string, act: (name: string, id: string) => undefined): Leaf {
  return leaf({
    summary,
    args: "<name> <id>",
    run: ({ positionals: [name, id] }) => act(name, ticketArg(name, id, "<id>")),
  });
}

export const iscCommands = {
  "add-isc": leaf({
    summary: "Append a new open ISC to Criteria, or an idea with --idea",
    args: "<name> <text...>",
    options: {
      title: {
        type: "string",
        description: "Required: the ticket's name, at most 8 words",
      },
      "attach-to": {
        type: "string",
        value: "<node>",
        description: "The progress node it belongs to (default: the active node)",
      },
      idea: {
        type: "boolean",
        description:
          "Note it as an idea: no done-when or commitment yet, so it stays out of open lists until promoted",
      },
    },
    run: ({ positionals, values }) =>
      cmdAddIsc(
        positionals[0],
        values.title,
        joined(positionals.slice(1)),
        values["attach-to"],
        values.idea === true
      ),
  }),
  "complete-isc": iscLeaf("Mark ISC-N as done", cmdCompleteIsc),
  "reopen-isc": iscLeaf("Reopen ISC-N (mark not done)", cmdReopenIsc),
  "promote-isc": iscLeaf("Turn an idea into an open ISC, keeping its id", cmdPromoteIsc),
  "list-isc": leaf({
    summary: "List open ISCs (default), or the closed, retired or idea ones",
    args: "<name>",
    options: {
      all: { type: "boolean", description: "Open, done, retired and ideas" },
      closed: { type: "boolean", description: "Done only" },
      retired: { type: "boolean", description: "Retired only" },
      ideas: { type: "boolean", description: "Ideas only" },
    },
    run: ({ positionals, values }) => cmdListIsc(positionals[0], iscListFlag(values)),
  }),
  "show-isc": iscLeaf("Print one ISC's full text", cmdShowIsc),
  "edit-isc": leaf({
    summary: "Rewrite ISC-N's text, keeping its id and state",
    args: "<name> <id> <text...>",
    run: ({ positionals: [name, id, ...text] }) =>
      cmdEditIsc(name, ticketArg(name, id, "<id>"), joined(text)),
  }),
  "retire-isc": leaf({
    summary: "Close ISC-N as no longer valid, not as done",
    args: "<name> <id>",
    options: {
      by: { type: "string", value: "<id>", description: "The ISC that supersedes it" },
    },
    run: ({ positionals: [name, id], values }) =>
      cmdRetireIsc(
        name,
        ticketArg(name, id, "<id>"),
        values.by === undefined ? null : ticketArg(name, values.by, "--by")
      ),
  }),
};
