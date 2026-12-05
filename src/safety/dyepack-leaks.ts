/**
 * Which session leaked a decoy: each dyepack hit joined to the plant of its
 * canary, the window that canary sat in the file, and the tool calls that
 * touched the decoy in that window.
 */

import type { LoggedEvent } from "../bronze/events";
import { honeytokenHits } from "../silver/honeytoken-hits";
import { honeytokenTrail } from "../silver/honeytoken-trail";
import { ROW_DAYS } from "../silver/model-call-rows";
import { runActivitySince } from "../silver/run-activity";

export interface Leak {
  hit: LoggedEvent;
  plant: LoggedEvent | null;
  liveUntil: string | null;
  touches: LoggedEvent[];
  /** Tool calls that ran someone else's code while the canary was live: a read the shield cannot see happens there. */
  suspects: LoggedEvent[];
}

// 2026-12-05: installers, script runners and pipe-to-shell; their child processes read files no hook sees
const RUNS_OTHERS_CODE = new Set([
  "npm",
  "npx",
  "pnpm",
  "yarn",
  "bun",
  "bunx",
  "pip",
  "pip3",
  "pipx",
  "uv",
  "uvx",
  "poetry",
  "cargo",
  "go",
  "gem",
  "bundle",
  "composer",
  "make",
  "sh",
  "bash",
  "python",
  "python3",
  "node",
  "deno",
  "docker",
]);

const runsOthersCode = (call: LoggedEvent) =>
  Array.isArray(call.programs) &&
  call.programs.some((p) => RUNS_OTHERS_CODE.has(String(p)));

const TOUCH_RANK: Record<string, number> = { read: 0, used: 1, named: 2 };

const rankOf = (touch: LoggedEvent) => TOUCH_RANK[String(touch.how)] ?? 3;

const byTs = (a: LoggedEvent, b: LoggedEvent) => a.ts.localeCompare(b.ts);

/** A call that got the key back leaked it most surely, then one that sent it, then one that only named the file. */
const byEvidence = (a: LoggedEvent, b: LoggedEvent) => rankOf(a) - rankOf(b);

const laterOnSameDecoy = (plant: LoggedEvent) => (e: LoggedEvent) =>
  e.machine === plant.machine && e.kind === plant.kind && e.ts > plant.ts;

const replacesDecoy = (e: LoggedEvent) =>
  e.type === "honeytoken_planted" || (e.type === "honeytoken_removed" && !e.kept);

const whileLive = (plant: LoggedEvent, liveUntil: string | null) => (e: LoggedEvent) =>
  e.machine === plant.machine &&
  e.ts > plant.ts &&
  (liveUntil === null || e.ts < liveUntil);

function leakOf(hit: LoggedEvent, trail: LoggedEvent[], calls: LoggedEvent[]): Leak {
  const plant = trail.find((e) => e.canaryId === hit.canaryId);
  if (!plant) return { hit, plant: null, liveUntil: null, touches: [], suspects: [] };

  const later = trail.filter(laterOnSameDecoy(plant));
  const liveUntil = later.find(replacesDecoy)?.ts ?? null;
  const live = whileLive(plant, liveUntil);
  const touches = later.filter((e) => e.type === "honeytoken_touched" && live(e));
  const suspects = calls.filter((c) => live(c) && runsOthersCode(c));

  return { hit, plant, liveUntil, touches: touches.sort(byEvidence), suspects };
}

const recentToolCalls = () =>
  runActivitySince(new Date(Date.now() - ROW_DAYS * 86_400_000)).filter(
    (e) => e.type === "tool_call"
  );

/** Every hit, newest first, with the plant, the touches and the suspect calls that point at the session that leaked it. */
export function dyepackLeaks(
  hits: LoggedEvent[] = honeytokenHits(),
  trail: LoggedEvent[] = honeytokenTrail(),
  calls: LoggedEvent[] = recentToolCalls()
): Leak[] {
  const ordered = [...trail].sort(byTs);
  const orderedCalls = [...calls].sort(byTs);

  return [...hits]
    .sort(byTs)
    .reverse()
    .map((hit) => leakOf(hit, ordered, orderedCalls));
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

function programCounts(calls: LoggedEvent[]): string {
  const counts = new Map<string, number>();

  for (const call of calls)
    for (const p of call.programs as string[])
      if (RUNS_OTHERS_CODE.has(p)) counts.set(p, (counts.get(p) ?? 0) + 1);

  return [...counts].map(([program, n]) => `${program} ×${n}`).join(", ");
}

function sessionLine(calls: LoggedEvent[]): string {
  const [first] = calls as [LoggedEvent];

  return `  ${sessionOf(first)}: ${programCounts(calls)}, first at ${first.ts}`;
}

function suspectLines(suspects: LoggedEvent[]): string[] {
  if (suspects.length === 0) return [];
  const bySession = Map.groupBy(suspects, (call) => String(call.session));

  return [
    "  Calls that ran someone else's code while it was live; their child processes are invisible to hooks:",
    ...[...bySession.values()].map(sessionLine),
  ];
}

function whereLive({ plant, liveUntil, touches, suspects }: Leak): string[] {
  if (!plant)
    return [
      "  No plant of this canary in the audit trail: another machine planted it, or it predates canary ids.",
    ];

  const touched = touches.length
    ? touches.map(touchLine)
    : ["  No tool call touched it while it was live."];

  return [
    `  Live ${plant.ts} until ${liveUntil ?? "now"}, planted in ${sessionOf(plant)}.`,
    ...touched,
    ...suspectLines(suspects),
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
