/**
 * Open tickets that look finished, read off the progress tree: a finished node that
 * worked on one, or a merged PR that says it closes one. Nothing here closes a
 * ticket; the session context lists them with the command that does.
 */

import { type Isc, parseIscs } from "./isc-line";
import type { ScopeTree, WorkNode } from "./progress-tree";
import { prNumber } from "./progress-tree-pr-number";
import { readProject } from "./projects";

export interface TicketsOfProject {
  criteria?: string;
  oldIscNumbers?: Record<string, string[]>;
}

export interface CloseProposal {
  ticket: string;
  title: string;
  because: string;
}

const TITLE_LENGTH = 80;

interface Pointer {
  ref: string;
  because: string;
}

function shortTitle(text: string): string {
  return text.length > TITLE_LENGTH ? `${text.slice(0, TITLE_LENGTH - 1)}…` : text;
}

/** The tickets a node says it worked on: the one it was opened for, and each one attached. */
export function ticketsOfNode(node: WorkNode): string[] {
  const attached = node.artifacts.filter((a) => a.kind === "isc").map((a) => a.ref);
  const opened = node.links.isc === undefined ? [] : [String(node.links.isc)];

  return [...new Set([...opened, ...attached])];
}

export interface TicketNode {
  node: string;
  title: string;
  status: WorkNode["status"];
}

/** The nodes that say they worked on the ticket, by its id or an old number that names it alone. */
export function nodesWorkingOn(
  tree: ScopeTree,
  ticket: string,
  oldIscNumbers: Record<string, string[]> = {}
): TicketNode[] {
  const names = new Set([
    ticket,
    ...Object.entries(oldIscNumbers)
      .filter(([, tickets]) => tickets.length === 1 && tickets[0] === ticket)
      .map(([old]) => old),
  ]);

  return [...tree.nodes.values()]
    .filter((node) => ticketsOfNode(node).some((ref) => names.has(ref)))
    .map((node) => ({ node: node.id, title: node.title, status: node.status }));
}

function* pointersOf(node: WorkNode): Generator<Pointer> {
  if (node.status === "done")
    for (const ref of ticketsOfNode(node))
      yield { ref, because: `its node "${node.title}" is finished` };

  for (const pr of node.settledPrs)
    if (pr.state === "merged")
      for (const ref of pr.closes)
        yield {
          ref,
          because: `PR ${prNumber(pr.ref)} merged ${pr.at.slice(0, 10)} closes it`,
        };
}

/** An old number counts only while it names a single ticket. */
function resolverFor(project: TicketsOfProject): (ref: string) => Isc | undefined {
  const open = new Map(parseIscs(project.criteria ?? "").map((isc) => [isc.id, isc]));

  return (ref) => {
    const renamed = project.oldIscNumbers?.[ref];

    return open.get(ref) ?? (renamed?.length === 1 ? open.get(renamed[0]) : undefined);
  };
}

export function proposeTicketCloses(
  tree: ScopeTree,
  project: TicketsOfProject
): CloseProposal[] {
  const resolve = resolverFor(project);
  const proposals = new Map<string, CloseProposal>();

  for (const node of tree.nodes.values())
    for (const { ref, because } of pointersOf(node)) {
      const isc = resolve(ref);
      if (isc && !proposals.has(isc.id))
        proposals.set(isc.id, { ticket: isc.id, title: shortTitle(isc.text), because });
    }

  return [...proposals.values()];
}

export function ticketsThatLookDone(tree: ScopeTree): CloseProposal[] {
  const project = readProject(tree.scope);

  return project ? proposeTicketCloses(tree, project) : [];
}
