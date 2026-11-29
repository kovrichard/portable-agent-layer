/**
 * Open tickets that look finished, read off the progress tree: a merged PR that says
 * it closes one, or a finished node linked to one. Nothing here closes a ticket; the
 * session context lists them with the command that does.
 */

import { type Isc, parseIscs } from "./isc-line";
import type { ScopeTree, WorkNode } from "./progress-tree";
import { readProject } from "./projects";

export interface TicketsOfProject {
  criteria?: string;
  changelog?: string;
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

function prNumber(ref: string): string {
  const digits = /(\d+)$/.exec(ref)?.[1];

  return digits ? `#${digits}` : ref;
}

function pointersOf(node: WorkNode): Pointer[] {
  const fromPrs = node.settledPrs
    .filter((pr) => pr.state === "merged")
    .flatMap((pr) =>
      (pr.closes ?? []).map((ref) => ({
        ref,
        because: `PR ${prNumber(pr.ref)} merged ${pr.at.slice(0, 10)} closes it`,
      }))
    );
  const linked = node.links.isc;
  const fromNode =
    node.status === "done" && linked !== undefined
      ? [{ ref: String(linked), because: `its node "${node.title}" is finished` }]
      : [];

  return [...fromPrs, ...fromNode];
}

/** An old number counts only while it names a single ticket. */
function resolverFor(project: TicketsOfProject): (ref: string) => Isc | undefined {
  const open = new Map(
    parseIscs(project.criteria ?? "")
      .filter((isc) => isc.status === "open")
      .map((isc) => [isc.id, isc])
  );

  return (ref) => {
    const renamed = project.oldIscNumbers?.[ref] ?? [];

    return open.get(ref) ?? (renamed.length === 1 ? open.get(renamed[0]) : undefined);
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
