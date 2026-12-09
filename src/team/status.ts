/**
 * The team at a glance: the verified log, its current key, who holds which
 * role, and what the last team sync refused or found missing. A refusal that
 * names a fork of the log is a split view: the store shows members different logs.
 */

import { teamEventRows } from "../silver/team-events";
import { teamSyncsSince, teamSyncTexts } from "../silver/team-syncs";
import type { TeamLog } from "./log";

const SYNC_WINDOW_MS = 30 * 86_400_000;

interface LastSync {
  ts: string;
  pushed: number;
  pulled: number;
  refused: string[];
  missing: string[];
}

interface HeldEvents {
  total: number;
  writers: number;
  types: Record<string, number>;
}

export interface TeamStatus {
  name: string;
  team: string;
  entry: number;
  epoch: string | null;
  roles: Record<string, number>;
  events: HeldEvents;
  lastSync: LastSync | null;
  splitView: string[];
}

/** The newest team sync of this team that uploaded and took in. */
function lastSyncOf(team: string, now: Date): LastSync | null {
  const since = new Date(now.getTime() - SYNC_WINDOW_MS);
  const found = teamSyncsSince(since)
    .filter((e) => e.team === team && e.pushed !== undefined)
    .at(-1);
  if (!found) return null;
  const text = teamSyncTexts(since).get(found.id);

  return {
    ts: found.ts,
    pushed: Number(found.pushed),
    pulled: Number(found.pulled),
    refused: text?.refused ?? [],
    missing: text?.missing ?? [],
  };
}

function countBy(keys: Iterable<string>): Record<string, number> {
  const counts: Record<string, number> = {};

  for (const key of keys) counts[key] = (counts[key] ?? 0) + 1;

  return counts;
}

function heldEvents(team: string): HeldEvents {
  const rows = teamEventRows(team);

  return {
    total: rows.length,
    writers: new Set(rows.map((r) => r.member)).size,
    types: countBy(rows.map((r) => r.type)),
  };
}

export function teamStatus(log: TeamLog, now: Date = new Date()): TeamStatus {
  const lastSync = lastSyncOf(log.team, now);

  return {
    name: log.state.name,
    team: log.team,
    entry: log.head.n,
    epoch: log.state.epochs.at(-1)?.eid ?? null,
    roles: countBy([...log.state.members.values()].map((m) => m.role)),
    events: heldEvents(log.team),
    lastSync,
    splitView: (lastSync?.refused ?? []).filter((line) => line.includes("fork")),
  };
}

const listed = (counts: Record<string, number>) =>
  Object.entries(counts).map(([key, n]) => `${n} ${key}`);

export function statusLines(status: TeamStatus): string[] {
  const sync = status.lastSync;
  const { events } = status;
  const lines = [
    `${status.name} (${status.team}), log entry ${status.entry}`,
    `Team key: ${status.epoch ?? "none yet"}`,
    `Members: ${listed(status.roles).join(", ")}`,
    events.total
      ? `Team events held: ${events.total} from ${events.writers} writer(s) (${listed(events.types).join(", ")})`
      : "Team events held: none",
    sync
      ? `Last sync ${sync.ts}: uploaded ${sync.pushed}, took in ${sync.pulled}`
      : "No team sync in the last 30 days (pal cli team sync)",
  ];

  if (status.splitView.length)
    lines.push(
      "Split view: the store showed a member another log. Do not trust it until resolved."
    );

  for (const line of sync?.refused ?? []) lines.push(`  refused ${line}`);

  for (const line of sync?.missing ?? [])
    lines.push(`  missing ${line} (pal cli team repair)`);

  return lines;
}
