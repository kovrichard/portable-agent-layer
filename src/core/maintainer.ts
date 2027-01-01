/**
 * Whether this is a checkout of PAL itself, told by a skill only the repository
 * has: package.json ships `src/` and `assets/`, never `.agents/`.
 */

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { palPkg } from "./paths";

const isPalCheckout = (root: string): boolean =>
  existsSync(resolve(root, ".agents", "skills", "reaction-audit", "SKILL.md"));

/** True when PAL runs from its checkout, or a session is working inside one. */
export function isMaintainerEnv(cwd: string = process.cwd()): boolean {
  return isPalCheckout(palPkg()) || isPalCheckout(cwd);
}
