import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { run as interaction } from "../src/tools/agent/interaction";
import { run as project } from "../src/tools/agent/project";
import { freshTestDir } from "./lib/test-home";

const TOOLS: [string, (argv: string[]) => Promise<number>][] = [
  ["interaction report", (argv) => interaction(["report", ...argv])],
  ["project list", (argv) => project(["list", ...argv])],
];

let home: string;

beforeEach(() => {
  home = freshTestDir(import.meta.file);
  process.env.PAL_HOME = home;
});

async function captured(
  stream: "log" | "error",
  call: () => Promise<number>
): Promise<{ code: number; text: string }> {
  const spy = spyOn(console, stream).mockImplementation(() => {});

  try {
    const code = await call();

    return { code, text: spy.mock.calls.map((c) => c.join(" ")).join("\n") };
  } finally {
    spy.mockRestore();
  }
}

describe.each(TOOLS)("pal cli %s", (name, run) => {
  test("--help prints its usage and succeeds", async () => {
    const { code, text } = await captured("log", () => run(["--help"]));
    expect(code).toBe(0);
    expect(text).toContain(`Usage: pal cli ${name}`);
  });

  test("an unknown flag is a usage error, not a crash", async () => {
    const { code, text } = await captured("error", () => run(["--definitely-bogus"]));
    expect(code).toBe(1);
    expect(text).toContain("error:");
    expect(text).toContain(`Usage: pal cli ${name}`);
  });
});

test("a call the tool cannot act on is refused with its usage", async () => {
  const { code, text } = await captured("error", () =>
    interaction(["report", "--days", "x"])
  );
  expect(code).toBe(1);
  expect(text).toContain("error: --days must be a positive number");
  expect(text).toContain("Usage: pal cli interaction report");
});
