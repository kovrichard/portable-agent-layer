import * as clack from "@clack/prompts";
import { DEFAULT_MODE } from "../core/modes";
import { raw as readSettings } from "../core/settings";
import { atTerminal, chooseLevel, setLevel } from "./mode-level";

/** Asks once how much PAL does on its own; true when it asked. */
export async function promptMode(): Promise<boolean> {
  if (!atTerminal() || readSettings().mode?.default !== undefined) return false;
  const chosen = await chooseLevel("How much should PAL do on its own?", DEFAULT_MODE);

  if (chosen === null) {
    clack.log.warn(`Skipped, so it stays ${DEFAULT_MODE} — will ask again next time`);

    return true;
  }

  setLevel(null, chosen);
  clack.log.success("Change it later, also for one project: pal cli mode");

  return true;
}
