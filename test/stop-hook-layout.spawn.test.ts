import { beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { removeOnceReleased } from "./lib/remove-once-released";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";
import { testHome } from "./lib/test-home";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

const ROOT = testHome(import.meta.file);
const STOP_HOOK = resolve(import.meta.dir, "../.agents/hooks/gates.ts");

const BAD_LAYOUT =
  "export function pick(x:number) {\n  const y = x\n  if (y) return 1;\n  return 2;\n}\n";
const GOOD_LAYOUT =
  "export function pick(x: number) {\n  const y = x;\n  if (y) return 1;\n\n  return 2;\n}\n";
const UNSORTED_IMPORTS =
  'import { b } from "./b";\nimport { a } from "./a";\n\nexport const both = [a, b];\n';
const KLINT_RULES =
  "rules:\n  core:\n    blank-line-before-control-flow: error\n    blank-line-after-block: error\n    no-string-match: error\n";

function git(cwd: string, ...args: string[]) {
  spawnSync("git", args, { cwd, stdio: "ignore" });
}

function put(dir: string, file: string, text: string) {
  mkdirSync(dirname(resolve(dir, file)), { recursive: true });
  writeFileSync(resolve(dir, file), text, "utf-8");
}

function makeRepo(name: string, gate: string): string {
  const dir = resolve(ROOT, name);
  const biome = { formatter: { enabled: true, indentStyle: "space" } };
  put(dir, "package.json", `${JSON.stringify({ scripts: { gates: gate } }, null, 2)}\n`);
  put(dir, "biome.json", `${JSON.stringify(biome, null, 2)}\n`);
  put(dir, "klint.yaml", `include:\n  - src\n${KLINT_RULES}`);
  put(dir, "test/klint.yaml", `include:\n  - "."\n${KLINT_RULES}`);
  put(dir, ".gitignore", ".klint\n");
  put(dir, "src/committed.ts", BAD_LAYOUT);
  git(dir, "init", "-q");
  git(dir, "config", "user.email", "t@example.com");
  git(dir, "config", "user.name", "t");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "init");

  return dir;
}

function stop(cwd: string) {
  const r = spawnSync("bun", ["run", STOP_HOOK], { cwd, encoding: "utf-8" });

  return { code: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

const text = (dir: string, file: string) => readFileSync(resolve(dir, file), "utf-8");

beforeAll(() => {
  removeOnceReleased(ROOT);
  mkdirSync(ROOT, { recursive: true });
});

describe("the layout the stop hook fixes", () => {
  test("a changed file is laid out and named to the agent, and the next stop goes through", () => {
    const dir = makeRepo("fixes", "echo fine");
    put(dir, "src/new.ts", BAD_LAYOUT);
    put(dir, "test/new.test.ts", BAD_LAYOUT);

    const first = stop(dir);

    expect(text(dir, "src/new.ts")).toBe(GOOD_LAYOUT);
    expect(text(dir, "test/new.test.ts")).toBe(GOOD_LAYOUT);
    expect(first.code).toBe(2);
    expect(first.stderr).toContain("src/new.ts");
    expect(first.stderr).toContain("test/new.test.ts");
    expect(first.stderr).toContain("gates pass");

    const second = stop(dir);

    expect(second.code).toBe(0);
    expect(JSON.parse(second.stdout).output).toBe("ok");
  });

  test("a file nobody changed stays as it is, and is not named", () => {
    const dir = makeRepo("leaves-committed", "echo fine");
    put(dir, "src/new.ts", BAD_LAYOUT);

    const { stderr } = stop(dir);

    expect(text(dir, "src/committed.ts")).toBe(BAD_LAYOUT);
    expect(stderr).not.toContain("committed.ts");
  });

  test("a fix that can change behaviour is left to the gates", () => {
    const dir = makeRepo("leaves-behaviour", "echo fine");
    const usesMatch = "export function first(s: string) {\n  return s.match(/a/);\n}\n";
    put(dir, "src/match.ts", usesMatch);
    put(dir, "src/imports.ts", UNSORTED_IMPORTS);

    const { code } = stop(dir);

    expect(text(dir, "src/match.ts")).toBe(usesMatch);
    expect(text(dir, "src/imports.ts")).toBe(UNSORTED_IMPORTS);
    expect(code).toBe(0);
  });

  test("a failing gate is reported together with the files that were laid out", () => {
    const dir = makeRepo("failing-gate", "echo broken-gate && exit 3");
    put(dir, "src/new.ts", BAD_LAYOUT);

    const { code, stderr } = stop(dir);

    expect(code).toBe(2);
    expect(stderr).toContain("broken-gate");
    expect(stderr).toContain("src/new.ts");
    expect(stderr).not.toContain("gates pass");
  });
});
