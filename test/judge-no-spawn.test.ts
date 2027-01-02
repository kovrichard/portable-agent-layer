import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { trackedFiles } from "./lib/tracked-files";

const HOOKS = resolve(import.meta.dir, "../src/hooks");
const INFERENCE = resolve(import.meta.dir, "../src/inference");

function sources(dir: string): string[] {
  return trackedFiles(dir).filter((path) => path.endsWith(".ts"));
}

test("hooks make judgments through the library, which exists", () => {
  expect(existsSync(resolve(INFERENCE, "judge.ts"))).toBe(true);
  expect(readFileSync(resolve(HOOKS, "handlers/reaction.ts"), "utf-8")).toContain(
    "inference/judge"
  );
});

test("no file under src/hooks or src/inference runs `pal cli judge` or spawns the CLI entry point", () => {
  for (const file of [...sources(HOOKS), ...sources(INFERENCE)]) {
    const text = readFileSync(file, "utf-8");
    expect(text).not.toMatch(/pal cli judge/);
    expect(text).not.toMatch(/["'`]cli["'],\s*["'`]judge["'`]/);
    expect(text).not.toMatch(/cli\/index(\.ts)?["'`]/);
  }
});
