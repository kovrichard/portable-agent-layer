import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
  compileRegexTrigger,
  isRegexTrigger,
  MAX_PATTERN_CHARS,
  MAX_PROMPT_CHARS,
  regexTriggerHits,
} from "../src/context/skill-regex";
import * as log from "../src/core/log";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
});

const errorOf = (trigger: string) => {
  const compiled = compileRegexTrigger(trigger);

  return "error" in compiled ? compiled.error : null;
};

const index = (...triggers: string[]) => ({
  skills: { deploy: { name: "deploy", triggers } },
});

describe("isRegexTrigger", () => {
  test("a trigger wrapped in slashes, with or without flags, is a regex", () => {
    expect(isRegexTrigger("/deploy/")).toBe(true);
    expect(isRegexTrigger("/\\bdeploy\\b/i")).toBe(true);
  });

  test("a phrase, a leading slash alone or an empty pattern is not", () => {
    expect(isRegexTrigger("slide deck")).toBe(false);
    expect(isRegexTrigger("/deploy")).toBe(false);
    expect(isRegexTrigger("//")).toBe(false);
    expect(isRegexTrigger("x/deploy/")).toBe(false);
    expect(isRegexTrigger("/deploy/I")).toBe(false);
  });
});

describe("compileRegexTrigger", () => {
  test("compiles the pattern with its flags", () => {
    const compiled = compileRegexTrigger("/\\bprod\\b/im");

    expect(compiled).toEqual({ regex: /\bprod\b/im });
  });

  test("only i, m, s and u are allowed as flags", () => {
    expect(errorOf("/a/imsu")).toBeNull();
    expect(errorOf("/a/g")).toContain('flags "g"');
    expect(errorOf("/a/y")).toContain("flags");
    expect(errorOf("/a/ii")).not.toBeNull();
  });

  test("a pattern that does not compile is refused, not thrown", () => {
    expect(errorOf("/deploy(/")).toMatch(/\S/);
    expect(errorOf("not a regex")).toBe("not written as /pattern/flags");
  });

  test("a pattern longer than the cap is refused", () => {
    expect(errorOf(`/${"a".repeat(MAX_PATTERN_CHARS)}/`)).toBeNull();
    expect(errorOf(`/${"a".repeat(MAX_PATTERN_CHARS + 1)}/`)).toBe(
      `pattern is longer than ${MAX_PATTERN_CHARS} characters`
    );
  });

  test("a repeated group is refused, a repeated escaped paren or optional group is not", () => {
    expect(errorOf("/(a+)+$/")).toContain("backtrack");
    expect(errorOf("/(ab)*/")).toContain("backtrack");
    expect(errorOf("/(ab){2,}/")).toContain("backtrack");
    expect(errorOf("/\\)+/")).toBeNull();
    expect(errorOf("/prod(uction)?/")).toBeNull();
  });
});

describe("regexTriggerHits", () => {
  test("tests the raw prompt, so word boundaries and co-occurrence count", () => {
    const triggers = index("/\\bdeploy\\b.*\\bprod\\b/i", "deploy");

    expect(regexTriggerHits("Deploy it to prod.", triggers)).toEqual([
      { skill: "deploy", trigger: "/\\bdeploy\\b.*\\bprod\\b/i" },
    ]);
    expect(regexTriggerHits("deployment to production", triggers)).toEqual([]);
  });

  test("without the i flag, case counts", () => {
    expect(regexTriggerHits("DEPLOY", index("/deploy/"))).toEqual([]);
  });

  test("a malformed trigger is skipped and logged while the others still fire", () => {
    const logged = spyOn(log, "logError").mockImplementation(() => {});
    const hits = regexTriggerHits("deploy now", index("/deploy(/", "/now/"));

    expect(hits).toEqual([{ skill: "deploy", trigger: "/now/" }]);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged.mock.calls[0]?.[0]).toBe("skill-match:regex");
    expect(String(logged.mock.calls[0]?.[1])).toContain("deploy /deploy(/");
    logged.mockRestore();
  });

  test("only the first MAX_PROMPT_CHARS characters of the prompt are tested", () => {
    const padding = "x".repeat(MAX_PROMPT_CHARS - 6);

    expect(regexTriggerHits(`${padding}deploy`, index("/deploy/"))).toHaveLength(1);
    expect(regexTriggerHits(`${padding}xdeploy`, index("/deploy/"))).toEqual([]);
  });

  test("an index without skills or triggers fires nothing", () => {
    expect(regexTriggerHits("deploy", {})).toEqual([]);
    expect(regexTriggerHits("deploy", { skills: { a: { name: "a" } } })).toEqual([]);
  });
});
