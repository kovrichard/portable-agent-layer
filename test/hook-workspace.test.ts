import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { enterHookWorkspace } from "../src/core/hook-payload";
import { freshTestDir } from "./lib/test-home";

const ORIGINAL_CWD = process.cwd();
const sandbox = freshTestDir(import.meta.file);
const workspace = resolve(sandbox, "repo");
mkdirSync(workspace, { recursive: true });

beforeEach(() => process.chdir(ORIGINAL_CWD));

describe("hooks run from the workspace Cursor names, not ~/.cursor", () => {
  test("the first workspace root becomes the working directory", () => {
    enterHookWorkspace({ conversation_id: "c", workspace_roots: [workspace] });
    expect(process.cwd()).toBe(realpathSync(workspace));
  });

  test("a workspace root that is not on disk leaves it alone", () => {
    enterHookWorkspace({ workspace_roots: [resolve(sandbox, "gone")] });
    expect(process.cwd()).toBe(ORIGINAL_CWD);
  });
});
