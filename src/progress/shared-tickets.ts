/**
 * Where teammates' tickets come from. The CLI plugs the team's source in, so
 * progress never imports team code; without it a project shows its own
 * tickets alone, on read and on write alike.
 */

import type { SharedTickets } from "./tickets";

type Source = (remote: string) => SharedTickets | undefined;

let source: Source = () => undefined;

export function shareTicketsFrom(next: Source): void {
  source = next;
}

export const sharedTicketsAt = (remote: string | undefined) =>
  remote ? source(remote) : undefined;
