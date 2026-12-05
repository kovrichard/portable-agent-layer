/**
 * Which session leaked a decoy: each dyepack hit joined to the plant of its
 * canary, the window that canary sat in the file, and the tool calls that
 * touched the decoy in that window.
 */

import type { LoggedEvent } from "../bronze/events";
import { honeytokenHits } from "../silver/honeytoken-hits";
import { honeytokenTrail } from "../silver/honeytoken-trail";

export interface Leak {
  hit: LoggedEvent;
  plant: LoggedEvent | null;
  liveUntil: string | null;
  touches: LoggedEvent[];
}

const TOUCH_RANK: Record<string, number> = { read: 0, used: 1, named: 2 };

const rankOf = (touch: LoggedEvent) => TOUCH_RANK[String(touch.how)] ?? 3;

const byTs = (a: LoggedEvent, b: LoggedEvent) => a.ts.localeCompare(b.ts);

/** A call that got the key back leaked it most surely, then one that sent it, then one that only named the file. */
const byEvidence = (a: LoggedEvent, b: LoggedEvent) => rankOf(a) - rankOf(b);

const laterOnSameDecoy = (plant: LoggedEvent) => (e: LoggedEvent) =>
  e.machine === plant.machine && e.kind === plant.kind && e.ts > plant.ts;

const replacesDecoy = (e: LoggedEvent) =>
  e.type === "honeytoken_planted" || (e.type === "honeytoken_removed" && !e.kept);

function leakOf(hit: LoggedEvent, trail: LoggedEvent[]): Leak {
  const plant = trail.find((e) => e.canaryId === hit.canaryId);
  if (!plant) return { hit, plant: null, liveUntil: null, touches: [] };

  const later = trail.filter(laterOnSameDecoy(plant));
  const liveUntil = later.find(replacesDecoy)?.ts ?? null;
  const touches = later.filter(
    (e) => e.type === "honeytoken_touched" && (liveUntil === null || e.ts < liveUntil)
  );

  return { hit, plant, liveUntil, touches: touches.sort(byEvidence) };
}

/** Every hit, newest first, with the plant and the touches that point at the session that leaked it. */
export function dyepackLeaks(
  hits: LoggedEvent[] = honeytokenHits(),
  trail: LoggedEvent[] = honeytokenTrail()
): Leak[] {
  const ordered = [...trail].sort(byTs);

  return [...hits]
    .sort(byTs)
    .reverse()
    .map((hit) => leakOf(hit, ordered));
}

const TOUCHED_HOW: Record<string, string> = {
  read: "got the key back",
  used: "sent the key",
  named: "named the file",
};

const sessionOf = (event: LoggedEvent) =>
  event.session ? `session ${event.session}` : "no session";

const touchLine = (touch: LoggedEvent) =>
  `  ${touch.ts}  ${sessionOf(touch)}: ${touch.tool} ${TOUCHED_HOW[String(touch.how)]}`;

function whereLive({ plant, liveUntil, touches }: Leak): string[] {
  if (!plant)
    return [
      "  No plant of this canary in the audit trail: another machine planted it, or it predates canary ids.",
    ];

  const touched = touches.length
    ? touches.map(touchLine)
    : [
        "  No tool call touched it while it was live; a process outside the agent may have read it.",
      ];

  return [
    `  Live ${plant.ts} until ${liveUntil ?? "now"}, planted in ${sessionOf(plant)}.`,
    ...touched,
  ];
}

/** The hit, then when its canary was live and every tool call that touched it then. */
export function leakLines(leak: Leak): string[] {
  const { hit } = leak;
  const credential = hit.credentialPresented ? ", with the stolen key" : "";

  return [
    `${hit.hitTs}  ${hit.kind} decoy ${hit.canaryId} used from ${hit.ip} (${hit.country || "?"}), ${hit.userAgent}${credential}`,
    ...whereLive(leak),
  ];
}

/** What pal cli honeytoken leaks prints: every leak, or that there is none. */
export function leakReport(leaks: Leak[] = dyepackLeaks()): string[] {
  if (leaks.length === 0)
    return ["No stolen decoy has been used. Run hits to pull new ones."];

  return leaks.flatMap(leakLines);
}
