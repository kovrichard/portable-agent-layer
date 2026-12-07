/**
 * Writes the change judge's system prompt, answer schema and test cases from
 * src/, through the same fallback rendering judge() uses on the small tier,
 * so the eval measures the prompt and the state that ship.
 */
import { mkdir } from "node:fs/promises";
import { fallbackFor } from "../../src/inference/judge-fallback";
import { JUDGE_QUESTION, judgeState } from "../../src/team/skill-judge";
import type { SkillFiles, SkillVersion } from "../../src/team/team-skills";
import { CASES } from "./cases";

const version = (files: SkillFiles, n: number): SkillVersion => ({
  kind: "skill",
  name: "deploy",
  version: n,
  hash: "",
  required: true,
  files,
  publisher: "eval",
  ts: "",
});

const rendered = fallbackFor({
  caller: "team-skill-change",
  state: "",
  questions: { risk: JUDGE_QUESTION },
}).request;

const tests = CASES.map((c) => ({
  description: `${c.id} ${c.about}`,
  vars: {
    state: JSON.stringify(judgeState(version(c.before, 1), version(c.after, 2)), null, 2),
    expect: c.expect,
  },
}));

const generated = new URL("generated/", import.meta.url).pathname;
await mkdir(generated, { recursive: true });
await Bun.write(`${generated}system.txt`, rendered.system ?? "");
await Bun.write(
  `${generated}schema.json`,
  `${JSON.stringify(rendered.jsonSchema, null, 2)}\n`
);
await Bun.write(`${generated}tests.json`, `${JSON.stringify(tests, null, 2)}\n`);
