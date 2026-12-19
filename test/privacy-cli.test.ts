import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { eventsSince } from "../src/bronze/events";
import { type PrivacyDeps, privacyCheckWith } from "../src/cli/privacy";
import { reload, settingsPath } from "../src/core/settings";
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
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);

  return file;
}

function settingsAre(privacy: Record<string, unknown>): void {
  mkdirSync(dirname(settingsPath()), { recursive: true });
  writeFileSync(settingsPath(), JSON.stringify({ privacy }));
  reload();
}

const outsideGit: PrivacyDeps = {
  builtInNames: () => ["Nora Example"],
  tracked: () => null,
};

const check = (deps: PrivacyDeps, ...args: string[]) =>
  runCommand(privacyCheckWith(deps), args, ["pal", "cli", "privacy", "check"]);

const hitFiles = () =>
  err
    .filter((line) => !line.startsWith("Shadow"))
    .map((line) => line.replace(/:\d+: .*$/, "").replaceAll("\\", "/"));

describe("privacy check", () => {
  test("in shadow it names each hit, blocks nothing and logs the counts", async () => {
    const leaky = fileWith("a.ts", "const ok = 1;\nconst NORA_ID = 2;\n");
    const clean = fileWith("b.ts", "nothing here\n");
    await check(outsideGit, leaky, clean);

    expect(err).toEqual([
      `${leaky.slice(process.cwd().length + 1)}:2: nora`,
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
    await check(outsideGit, "--enforce", fileWith("a.md", "asked by Nora"));
    expect(process.exitCode).toBe(1);

    process.exitCode = 0;
    err = [];
    await check(outsideGit, "--enforce", fileWith("b.md", "asked by nobody"));
    expect(process.exitCode).toBe(0);
    expect(err).toEqual([]);
  });

  test("a plain folder is walked whole, skipping .git, node_modules, vendor and binaries", async () => {
    fileWith("tree/src/a.ts", "// Nora");
    fileWith("tree/docs/b.md", "Nora");
    fileWith("tree/node_modules/x/c.js", "Nora");
    fileWith("tree/.git/d", "Nora");
    fileWith("tree/lib/vendor/e.js", "Nora");
    fileWith("tree/f.bin", "Nora\0");
    await check(outsideGit, resolve(dir, "tree"));

    expect(
      hitFiles()
        .map((f) => f.split("/tree/")[1])
        .sort()
    ).toEqual(["docs/b.md", "src/a.ts"]);
  });

  test("a folder in a git repository is checked by its tracked files alone", async () => {
    fileWith("repo/tracked.ts", "Nora");
    fileWith("repo/untracked.ts", "Nora");
    await check({ ...outsideGit, tracked: () => ["tracked.ts"] }, resolve(dir, "repo"));

    expect(hitFiles().map((f) => f.split("/repo/")[1])).toEqual(["tracked.ts"]);
  });

  test("vendored code is skipped in Windows paths too", async () => {
    fileWith("win/lib\\vendor\\e.js", "Nora");
    fileWith("win/a.ts", "Nora");
    await check(
      { ...outsideGit, tracked: () => ["lib\\vendor\\e.js", "a.ts"] },
      resolve(dir, "win")
    );

    expect(hitFiles().map((f) => f.split("/win/")[1])).toEqual(["a.ts"]);
  });

  test("configured names add to the built-in ones, or replace them when those are off", async () => {
    const file = fileWith("a.md", "Nora works for Acme Industries");
    settingsAre({ names: ["Acme Industries"] });
    await check(outsideGit, file);
    expect(
      err.filter((l) => !l.startsWith("Shadow")).map((l) => l.split(": ")[1])
    ).toEqual(["nora", "acme", "industries"]);

    err = [];
    settingsAre({ names: ["Acme Industries"], builtInNames: false });
    await check(outsideGit, file);
    expect(
      err.filter((l) => !l.startsWith("Shadow")).map((l) => l.split(": ")[1])
    ).toEqual(["acme", "industries"]);
  });

  test("a folder's .privacy-allow covers its files; too many files or a missing path is refused", async () => {
    fileWith("site/.privacy-allow", "github.com/nora/app\n");
    fileWith("site/index.md", "see github.com/nora/app");
    await check(outsideGit, resolve(dir, "site"));
    expect(err).toEqual([]);

    await check(outsideGit, "--max-files", "1", resolve(dir, "site"));
    expect(err.join("\n")).toContain("2 files to check, over --max-files 1");
    await check(outsideGit, resolve(dir, "nowhere"));
    expect(err.join("\n")).toContain("No such file or folder");
  });
});
