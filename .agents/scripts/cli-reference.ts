import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { commandReferenceJson } from "../../src/cli/command-reference";

const OUT = resolve(import.meta.dir, "..", "..", "assets", "cli", "commands.json");

writeFileSync(OUT, commandReferenceJson());
console.log(`wrote ${OUT}`);
