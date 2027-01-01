import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

interface HookEntry {
  matcher: string;
  hooks: { command: string }[];
}

test("the gates stop a subagent from handing its report back, and no other tool call", () => {
  const settings = JSON.parse(
    readFileSync(resolve(import.meta.dir, "../.claude/settings.json"), "utf8")
  );
  const gated = (settings.hooks.PreToolUse as HookEntry[]).filter((entry) =>
    entry.hooks.some((hook) => hook.command.includes("gates.ts --subagent"))
  );

  expect(gated.map((entry) => entry.matcher)).toEqual(["SubagentHandback"]);
});
