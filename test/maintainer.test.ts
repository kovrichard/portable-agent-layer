import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { isMaintainerEnv } from "../src/core/maintainer";
import { testHome } from "./lib/test-home";

const REPO_ROOT = resolve(import.meta.dir, "..");
const ELSEWHERE = testHome(import.meta.file);

describe("a checkout of PAL itself", () => {
  test("is known when PAL runs from it", () => {
    process.env.PAL_PKG = REPO_ROOT;
    expect(isMaintainerEnv(ELSEWHERE)).toBe(true);
  });

  test("is known when a package install works inside it", () => {
    process.env.PAL_PKG = ELSEWHERE;
    expect(isMaintainerEnv(REPO_ROOT)).toBe(true);
  });

  test("is not seen in a package install working elsewhere", () => {
    process.env.PAL_PKG = ELSEWHERE;
    expect(isMaintainerEnv(ELSEWHERE)).toBe(false);
  });
});
