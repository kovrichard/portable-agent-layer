/**
 * opencode keeps every instruction and permission install ever merged in, so a
 * PAL home that is gone (a deleted sandbox) stays referenced for good. Install
 * drops the entries of a PAL home whose files no longer exist; the user's own
 * entries never match a PAL file's path, so they stay.
 */

import { existsSync } from "node:fs";
import { removePalHomeAllow } from "./permission";

type OpencodeConfig = Record<string, unknown>;

const slashed = (path: string) => path.replaceAll("\\", "/");

/** The PAL home an instruction points into, when it is one of PAL's own files. */
function palHomeOf(entry: string, palFiles: string[]): string | null {
  const path = slashed(entry);
  const file = palFiles.find((tail) => path.endsWith(`/${tail}`));

  return file ? path.slice(0, -(file.length + 1)) : null;
}

/**
 * `palFiles` are PAL's instruction files relative to a PAL home, such as
 * `docs/STEERING_RULES.md`; `current` is the PAL home being installed.
 */
export function withoutStalePalHomes(
  config: OpencodeConfig,
  palFiles: string[],
  current: string,
  exists: (path: string) => boolean = existsSync
): OpencodeConfig {
  const instructions = Array.isArray(config.instructions)
    ? (config.instructions as string[])
    : [];
  const stale = new Set(
    instructions
      .filter((entry) => !exists(entry))
      .map((entry) => palHomeOf(entry, palFiles))
      .filter((home): home is string => !!home && home !== slashed(current))
  );
  if (stale.size === 0) return config;
  const kept = instructions.filter((entry) => {
    const home = palHomeOf(entry, palFiles);

    return !home || !stale.has(home);
  });

  return [...stale].reduce((next, home) => removePalHomeAllow(next, `${home}/**`), {
    ...config,
    instructions: kept,
  } as OpencodeConfig);
}
