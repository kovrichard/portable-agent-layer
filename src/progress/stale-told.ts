/** Which closings a session of each project was already told about, so each is announced once per machine. */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { stateDir } from "../core/paths";
import type { ScopeTree } from "./progress-tree-types";

const toldFile = () => resolve(stateDir(), "stale-work", "told.json");

function readTold(): Record<string, string> {
  try {
    return JSON.parse(readFileSync(toldFile(), "utf-8")) as Record<string, string>;
  } catch {
    return {};
  }
}

/** How many of the project's items were closed as stale since a session was last told, which this call marks as told. */
export function tellClosedAsStale(tree: ScopeTree): number {
  const closings = [...tree.nodes.values()].flatMap((node) => node.closedAsStale ?? []);
  const told = readTold();
  const news = closings.filter((at) => at > (told[tree.scope] ?? "")).sort();
  const newest = news.at(-1);
  if (!newest) return 0;
  mkdirSync(dirname(toldFile()), { recursive: true });
  writeFileSync(toldFile(), JSON.stringify({ ...told, [tree.scope]: newest }), "utf-8");

  return news.length;
}
