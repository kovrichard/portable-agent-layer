/**
 * Writes the system prompt, the schema and one test per case straight from
 * skillCheckRequest(), so the eval always measures the request that ships.
 */
import { mkdir } from "node:fs/promises";
import { skillCheckRequest } from "../../src/context/skill-check-prompt";
import { CASES, toldOf } from "./cases";

const generated = new URL("generated/", import.meta.url).pathname;
await mkdir(generated, { recursive: true });

const write = (file: string, value: unknown) =>
  Bun.write(`${generated}${file}`, `${JSON.stringify(value, null, 2)}\n`);

const { system, jsonSchema } = skillCheckRequest(toldOf(CASES[0]));
await Bun.write(`${generated}system.txt`, system);
await write("schema.json", jsonSchema);
await write(
  "tests.json",
  CASES.map((c) => ({
    description: `${c.id} ${c.description}`,
    vars: { caseId: c.id, user: skillCheckRequest(toldOf(c)).user },
  }))
);
