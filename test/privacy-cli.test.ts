import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { eventsSince } from "../src/bronze/events";
import { privacyCheckWith } from "../src/cli/privacy";
import { reload } from "../src/core/settings";
import { runCommand } from "../src/tools/lib/command";
import { freshTestDir } from "./lib/test-home";

let dir: string;
let err: string[];

beforeEach(() => {
  dir = freshTestDir(import.meta.file);
  process.env.PAL_HOME = resolve(dir, "home");
  reload();
  err = [];
  spyOn(console, "error").mockImplementation((...a) => err.push(a.join(" ")));
  process.exitCode = 0;
});

function fileWith(name: string, text: string): string {
  const file = resolve(dir, name);
  writeFileSync(file, text);

  return file;
}

const check = (...args: string[]) =>
  runCommand(privacyCheckWith({ names: () => ["Nora Example"], files: () => [] }), args, [
    "pal",
    "cli",
    "privacy",
    "check",
  ]);

describe("privacy check", () => {
  test("in shadow it names each hit, blocks nothing and logs the counts", async () => {
    const leaky = fileWith("a.ts", "const ok = 1;\nconst NORA_ID = 2;\n");
    const clean = fileWith("b.ts", "nothing here\n");
    await check(leaky, clean);

    expect(err).toEqual([
      `${leaky}:2: nora`,
      "Shadow: 1 personal name(s) found; nothing blocked (--enforce blocks)",
    ]);
    expect(process.exitCode).toBe(0);
    expect(eventsSince("privacy_check", new Date(0)).at(-1)).toMatchObject({
      files: 2,
      hits: 1,
      enforced: false,
    });
  });

  test("with --enforce a hit fails the check, and a clean file passes quietly", async () => {
    await check("--enforce", fileWith("a.md", "asked by Nora"));
    expect(process.exitCode).toBe(1);

    process.exitCode = 0;
    err = [];
    await check("--enforce", fileWith("b.md", "asked by nobody"));
    expect(process.exitCode).toBe(0);
    expect(err).toEqual([]);
  });
});
