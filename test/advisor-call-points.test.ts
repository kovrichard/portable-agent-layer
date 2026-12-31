import { describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { advisorCallIds, callPoints } from "../eval/advisor/call-points";
import { freshTestDir } from "./lib/test-home";

const line = (value: unknown) => JSON.stringify(value);
const assistant = (...content: unknown[]) =>
  line({ type: "assistant", message: { content } });
const user = (content: unknown) => line({ type: "user", message: { content } });
const advisorCall = (id: string) => ({
  type: "server_tool_use",
  id,
  name: "advisor",
  input: {},
});
const advisorResult = (id: string) => ({
  type: "advisor_tool_result",
  tool_use_id: id,
  content: { type: "advisor_redacted_result" },
});

function transcript(lines: string[]): string {
  const path = resolve(freshTestDir(import.meta.file), "session.jsonl");
  writeFileSync(path, `${lines.join("\n")}\n`);

  return path;
}

const texts = (entries: { text: string }[]) => entries.map((e) => e.text).join("\n");

describe("advisorCallIds", () => {
  test("finds the advisor's server call and skips other tools and sidechains", () => {
    expect(advisorCallIds(assistant(advisorCall("s1")))).toEqual(["s1"]);
    expect(
      advisorCallIds(assistant({ type: "server_tool_use", id: "w", name: "web_search" }))
    ).toEqual([]);
    expect(
      advisorCallIds(
        line({
          isSidechain: true,
          type: "assistant",
          message: { content: [advisorCall("s2")] },
        })
      )
    ).toEqual([]);
  });
});

describe("callPoints", () => {
  test("nothing after the call reaches the history before it", async () => {
    const path = transcript([
      user("build the parser"),
      assistant({ type: "text", text: "reading the code first" }),
      assistant(
        { type: "text", text: "plan is ready" },
        advisorCall("s1"),
        advisorResult("s1")
      ),
      assistant({ type: "text", text: "LATER the advice says test first" }),
      user("LATER you broke the build"),
    ]);

    const [point] = await callPoints(path);

    expect(point.callId).toBe("s1");
    expect(texts(point.before)).toContain("plan is ready");
    expect(texts(point.before)).not.toContain("LATER");
    expect(point.before.some((e) => e.kind === "advice" || e.kind === "tool_call")).toBe(
      false
    );
    expect(texts(point.after)).toContain("LATER you broke the build");
    expect(point.after[0].text).toContain("advisor");
  });

  test("a second call keeps the first call and its result in its history", async () => {
    const path = transcript([
      user("go"),
      assistant(advisorCall("s1")),
      assistant(advisorResult("s1")),
      assistant({ type: "text", text: "between" }),
      assistant(advisorCall("s2")),
    ]);

    const points = await callPoints(path);

    expect(points.map((p) => p.callId)).toEqual(["s1", "s2"]);
    expect(texts(points[1].before)).toContain("between");
    expect(points[1].before.some((e) => e.kind === "advice")).toBe(true);
  });
});
