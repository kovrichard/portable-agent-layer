import { beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { CLOSING_MARK } from "../src/core/closing-line";
import { identity, reload } from "../src/core/settings";
import { stopTurn } from "../src/hooks/lib/stop";
import { readTree, scopeOf } from "../src/progress/progress-tree";
import { sandboxContextRuleDirs } from "./lib/context-rule-dirs";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";
import { freshTestDir } from "./lib/test-home";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

let home: string;

beforeEach(() => {
  home = freshTestDir(import.meta.file);
  process.env.PAL_HOME = home;
  process.env.PAL_INFERENCE_DISABLED = "1";
  process.env.CLAUDE_PROJECT_DIR = home;
  reload();
  sandboxContextRuleDirs(resolve(home, "agents"));
});

type Line = (role: "user" | "assistant", text: string, at: number) => object;

const formats: Record<string, Line> = {
  "Claude Code": (role, text) => ({ type: role, message: { content: text } }),
  Codex: (role, text) => ({
    type: "response_item",
    payload: { type: "message", role, content: [{ text }] },
  }),
  Copilot: (role, text) => ({ type: `${role}.message`, data: { content: text } }),
  Antigravity: (role, content, at) =>
    role === "user"
      ? { step_index: at, type: "USER_INPUT", source: "USER_EXPLICIT", content }
      : { step_index: at, type: "PLANNER_RESPONSE", source: "MODEL", content },
};

const PAD = "x".repeat(700);

async function stoppedAtAfter(line: Line, lastReply: string) {
  const transcript = resolve(home, "transcript.jsonl");
  const turns = [`Looked. ${PAD}`, `Looked. ${PAD}`, lastReply].flatMap((reply, turn) => [
    line("user", `ask ${turn} ${PAD}`, 2 * turn),
    line("assistant", reply, 2 * turn + 1),
  ]);
  writeFileSync(transcript, turns.map((turn) => JSON.stringify(turn)).join("\n"));
  await stopTurn({ transcript_path: transcript, session_id: "s-note" });
  const { nodes } = readTree(scopeOf(home), undefined, "s-note");

  return [...nodes.values()].map((node) => node.stoppedAt);
}

describe("a stop leaves the session's last line for the next one", () => {
  for (const [agent, line] of Object.entries(formats)) {
    test(`${agent}: the closing line`, async () => {
      const closing = `Work.\n\n${CLOSING_MARK} ${identity().ai.name}: The docs are left.`;
      expect(await stoppedAtAfter(line, closing)).toEqual(["The docs are left."]);
    });

    test(`${agent}: the start of the reply, when the template has no such line`, async () => {
      expect(await stoppedAtAfter(line, "The docs are left.\n\nDetails.")).toEqual([
        "The docs are left. Details.",
      ]);
    });
  }
});
