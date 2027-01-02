import { describe, expect, test } from "bun:test";
import { existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { freshTestDir } from "./lib/test-home";
import { trackedFiles, trackedNames } from "./lib/tracked-files";

const HELPER = resolve(import.meta.dir, "lib", "tracked-files.ts");

describe("the repo files a test scans", () => {
  test("hold a tracked file at any depth, by its absolute path", () => {
    expect(trackedFiles("test")).toContain(HELPER);
  });

  test("leave out a file that is on disk but not in git", () => {
    const untracked = resolve(freshTestDir(import.meta.file), "untracked.ts");
    writeFileSync(untracked, "");

    expect(existsSync(untracked)).toBe(true);
    expect(trackedFiles(".")).not.toContain(untracked);
  });

  test("stay inside the folders asked for", () => {
    expect(trackedFiles("src", "assets")).not.toContain(HELPER);
  });

  test("by name are only the ones directly in the folder", () => {
    expect(trackedNames("test/lib")).toContain("tracked-files.ts");
    expect(trackedNames("test")).toContain("setup.ts");
    expect(trackedNames("test")).not.toContain("tracked-files.ts");
  });
});

describe("a scan that would look at nothing fails", () => {
  test("for a folder that does not exist, also beside one that does", () => {
    expect(() => trackedFiles("no-such-folder")).toThrow(/no-such-folder/);
    expect(() => trackedFiles("src", "no-such-folder")).toThrow(/no-such-folder/);
    expect(() => trackedNames("no-such-folder")).toThrow(/no-such-folder/);
  });

  test("for a folder that holds only untracked files", () => {
    const folder = freshTestDir(import.meta.file);
    writeFileSync(resolve(folder, "untracked.ts"), "");

    expect(() => trackedFiles(folder)).toThrow(/no tracked file/);
  });

  test("by name, for a folder whose tracked files are all deeper", () => {
    expect(() => trackedNames("src")).toThrow(/no tracked file/);
  });
});
