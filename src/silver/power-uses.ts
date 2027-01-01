import type { LoggedEvent } from "../bronze/events";
import { POWER_COMMANDS_VERSION, type Power, powersUsedBy } from "../core/powers";
import { firstPerId } from "./rows";
import { readSilver, type SilverTable } from "./silver";

/** One shell command that used a power; the tool call's own event knows its session. */
export interface PowerUse {
  id: string;
  ts: string;
  powers: Power[];
}

function commandOf({ input }: LoggedEvent): string {
  const command = (input as { command?: unknown } | undefined)?.command;

  return typeof command === "string" ? command : "";
}

function useIn(event: LoggedEvent): PowerUse[] {
  const powers = powersUsedBy(commandOf(event));

  return powers.length > 0 ? [{ id: event.id, ts: event.ts, powers }] : [];
}

export const powerUsesTable: SilverTable<PowerUse[], PowerUse[]> = {
  name: "power-uses",
  summary:
    "Every shell command that pushed, merged, released or deleted something git or PAL cannot bring back",
  version: POWER_COMMANDS_VERSION,
  window: "all",
  source: "event-text",
  types: ["tool_call"],
  fromMonth: (rows) => firstPerId(rows.flatMap(useIn)),
  combine: (parts) => firstPerId(parts.flat()),
  merge: (earlier, later) => firstPerId([...earlier, ...later]),
};

export function powerUsesSince(since: Date): PowerUse[] {
  const from = since.toISOString();

  return readSilver(powerUsesTable, undefined, since).filter(({ ts }) => ts >= from);
}
