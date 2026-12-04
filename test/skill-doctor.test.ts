import { beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, resolve } from "node:path";
import {
  type DoctorReport,
  formatReport,
  formatSummary,
  lintSkill,
  resolveSkillDir,
} from "../src/tools/lib/skill-doctor";
import { removeOnceReleased } from "./lib/remove-once-released";
import { testHome } from "./lib/test-home";

const ROOT = testHome(import.meta.file);

let counter = 0;
/**
 * Write a skill fixture and return its directory. The folder is named after the
 * skill's frontmatter `name` so the name/folder check passes by default; tests
 * that target other checks stay isolated.
 */
function fixture(skillMd: string, extra: Record<string, string> = {}): string {
  counter += 1;
  const name = /^name:\s*(.+)$/m.exec(skillMd)?.[1]?.trim() ?? "skill";
  const dir = resolve(ROOT, `case-${counter}`, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, "SKILL.md"), skillMd);

  for (const [file, content] of Object.entries(extra)) {
    const target = resolve(dir, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }

  return dir;
}

const GOOD = `---
name: good-skill
description: "Summarizes a thing into a report. Use when the user asks to summarize a thing."
metadata:
  triggers:
    - "good-skill"
    - "good skill"
    - "summarize a thing"
---

# Good skill

1. Read the input.
2. Produce the output.
`;

function levelOf(dir: string, check: string) {
  return lintSkill(dir).findings.find((f) => f.check === check)?.level;
}

beforeAll(() => {
  removeOnceReleased(ROOT);
  mkdirSync(ROOT, { recursive: true });
});

describe("lintSkill", () => {
  test("a well-formed skill has zero errors", () => {
    const r = lintSkill(fixture(GOOD));
    expect(r.errors).toBe(0);
  });

  test("missing SKILL.md is a structural error", () => {
    const dir = resolve(ROOT, "empty");
    mkdirSync(dir, { recursive: true });
    const r = lintSkill(dir);
    expect(r.errors).toBe(1);
    expect(r.findings[0].check).toBe("structure");
  });

  test("uppercase name fails the charset rule", () => {
    const dir = fixture(GOOD.replace("good-skill", "BadName"));
    expect(levelOf(dir, "name.charset")).toBe("error");
  });

  test("name over 64 chars fails the length rule", () => {
    const long = "a".repeat(70);
    const dir = fixture(GOOD.replace("good-skill", long));
    expect(levelOf(dir, "name.length")).toBe("error");
  });

  test("reserved word in name is an error", () => {
    const dir = fixture(GOOD.replace("good-skill", "claude-helper"));
    expect(levelOf(dir, "name.reserved")).toBe("error");
  });

  test("description over 1024 chars fails", () => {
    const huge = `Does a thing. Use when needed. ${"x".repeat(1100)}`;
    const dir = fixture(GOOD.replace(/description: .*/, `description: ${huge}`));
    expect(levelOf(dir, "description.length")).toBe("error");
  });

  test("description without a 'when' trigger warns", () => {
    const dir = fixture(
      GOOD.replace(/description: .*/, "description: Summarizes things.")
    );
    expect(levelOf(dir, "description.trigger")).toBe("warn");
  });

  test("first-person description warns on point-of-view", () => {
    const dir = fixture(
      GOOD.replace(
        /description: .*/,
        "description: I can help you when you need a summary."
      )
    );
    expect(levelOf(dir, "description.pov")).toBe("warn");
  });

  test("angle brackets in description warn (not error)", () => {
    const dir = fixture(
      GOOD.replace(
        /description: .*/,
        "description: Stores under <project>. Use when tracking."
      )
    );
    expect(levelOf(dir, "description.xml")).toBe("warn");
    expect(lintSkill(dir).errors).toBe(0);
  });

  test("unquoted description warns on quoting", () => {
    const dir = fixture(
      GOOD.replace(
        /description: .*/,
        "description: Summarizes a thing. Use when summarizing."
      )
    );
    expect(levelOf(dir, "description.quoted")).toBe("warn");
    expect(lintSkill(dir).errors).toBe(0);
  });

  test("double-quoted description passes the quoting check", () => {
    expect(levelOf(fixture(GOOD), "description.quoted")).toBe("pass");
  });

  function descriptionFindings(dir: string) {
    return lintSkill(dir).findings.filter((f) => f.check.startsWith("description"));
  }

  test("a good description passes every description check, in order", () => {
    const length =
      "Summarizes a thing into a report. Use when the user asks to summarize a thing."
        .length;

    expect(descriptionFindings(fixture(GOOD))).toEqual([
      { level: "pass", check: "description.length", message: `${length}/160 chars` },
      {
        level: "pass",
        check: "description.quoted",
        message: "value is wrapped in double quotes",
      },
      { level: "pass", check: "description.xml", message: "no XML tags" },
      {
        level: "pass",
        check: "description.trigger",
        message: "states when to use the skill",
      },
      { level: "pass", check: "description.pov", message: "third person" },
    ]);
  });

  test("a description of exactly 1024 chars is no error, only over the 160-char budget", () => {
    const exact = `Use when ${"a".repeat(1015)}`;
    const dir = fixture(GOOD.replace(/description: .*/, `description: "${exact}"`));

    expect(descriptionFindings(dir)[0]).toMatchObject({
      level: "warn",
      check: "description.length",
    });
    expect(descriptionFindings(dir)[0]?.message).toStartWith(
      "1024 chars is over the 160-char budget"
    );
  });

  test("a bad description says what is wrong with it", () => {
    const bad = `I can store it under <project>. ${"a".repeat(1000)}`;
    const dir = fixture(GOOD.replace(/description: .*/, `description: ${bad}`));

    expect(descriptionFindings(dir)).toEqual([
      {
        level: "error",
        check: "description.length",
        message: `${bad.length} chars exceeds 1024`,
      },
      {
        level: "warn",
        check: "description.quoted",
        message:
          'value is not wrapped in double quotes — unquoted YAML mis-parses on colons, commas, and quotes; wrap it in "..." (escaping any inner " as \\")',
      },
      {
        level: "warn",
        check: "description.xml",
        message:
          "contains angle-bracket content — Anthropic disallows XML tags; rephrase placeholders like <x> in prose",
      },
      {
        level: "warn",
        check: "description.trigger",
        message:
          "no 'when to use' trigger — add 'Use when …' so the dispatcher can match it",
      },
      {
        level: "warn",
        check: "description.pov",
        message:
          "reads first/second person — write descriptions in third person (e.g. 'Processes…', 'Generates…')",
      },
    ]);
  });

  test("a missing description is a single error", () => {
    const dir = fixture(GOOD.replace(/description: .*\n/, ""));

    expect(descriptionFindings(dir)).toEqual([
      {
        level: "error",
        check: "description",
        message: "Missing `description` in frontmatter",
      },
    ]);
  });

  test("a skill with no declared triggers warns", () => {
    const noTriggers = GOOD.replace(/metadata:\n(?: {2}.*\n| {4}.*\n)+/, "");

    expect(levelOf(fixture(noTriggers), "metadata.triggers")).toBe("warn");
  });

  test("a thin trigger list warns", () => {
    const thin = GOOD.replace('    - "summarize a thing"\n', "");

    expect(levelOf(fixture(thin), "metadata.triggers")).toBe("warn");
  });

  test("a full trigger list passes", () => {
    expect(levelOf(fixture(GOOD), "metadata.triggers")).toBe("pass");
  });

  test("a top-level triggers key does not count as declared", () => {
    const topLevel = GOOD.replace(/metadata:\n {2}triggers:/, "triggers:");

    expect(levelOf(fixture(topLevel), "metadata.triggers")).toBe("warn");
  });

  test("triggers leading with the skill name then its de-hyphenated form pass", () => {
    expect(levelOf(fixture(GOOD), "metadata.triggers.lead")).toBe("pass");
  });

  test("triggers not leading with the skill name warn", () => {
    const wrongFirst = GOOD.replace('    - "good-skill"\n', "");

    expect(levelOf(fixture(wrongFirst), "metadata.triggers.lead")).toBe("warn");
  });

  test("a regex trigger that would be skipped warns with the reason", () => {
    const withRegex = (trigger: string) =>
      GOOD.replace(
        '    - "summarize a thing"\n',
        `    - "summarize a thing"\n    - ${trigger}\n`
      );
    const finding = lintSkill(fixture(withRegex("/(a)+/"))).findings.find(
      (f) => f.check === "metadata.triggers.regex"
    );

    expect(finding?.level).toBe("warn");
    expect(finding?.message).toContain("/(a)+/ is skipped: a group repeated");
    expect(levelOf(fixture(withRegex("/\\bthing\\b/i")), "metadata.triggers.regex")).toBe(
      undefined
    );
  });

  test("a missing de-hyphenated second trigger warns", () => {
    const wrongSecond = GOOD.replace('    - "good skill"\n', "");

    expect(levelOf(fixture(wrongSecond), "metadata.triggers.lead")).toBe("warn");
  });

  test("a single-word skill needs only its own name to lead", () => {
    const oneWord = GOOD.replaceAll("good-skill", "goodskill").replace(
      '    - "good skill"\n',
      ""
    );

    expect(levelOf(fixture(oneWord), "metadata.triggers.lead")).toBe("pass");
  });

  test("body over 500 lines warns", () => {
    const big = `${GOOD}\n${"line\n".repeat(520)}`;
    const dir = fixture(big);
    expect(levelOf(dir, "body.length")).toBe("warn");
  });

  test("nested references warn", () => {
    const skill = `${GOOD}\nSee [advanced](advanced.md).\n`;
    const dir = fixture(skill, { "advanced.md": "More: see [details](details.md).\n" });
    expect(levelOf(dir, "references.depth")).toBe("warn");
  });

  test("one-level reference passes", () => {
    const skill = `${GOOD}\nSee [advanced](advanced.md).\n`;
    const dir = fixture(skill, { "advanced.md": "Just text, no further links.\n" });
    expect(levelOf(dir, "references.depth")).toBe("pass");
  });

  test("a reference that only links back to SKILL.md is not nested", () => {
    const skill = `${GOOD}\nSee [advanced](advanced.md).\n`;
    const dir = fixture(skill, {
      "advanced.md": "Read [SKILL.md](SKILL.md) first, then follow these steps.\n",
    });
    expect(levelOf(dir, "references.depth")).toBe("pass");
  });

  test("windows-style path in body warns", () => {
    const dir = fixture(`${GOOD}\nRun scripts\\helper.py to start.\n`);
    expect(levelOf(dir, "paths")).toBe("warn");
  });

  test("intentional Windows cmd.exe example does not warn on paths", () => {
    const dir = fixture(
      `${GOOD}\n# Windows cmd.exe:\nbun %USERPROFILE%\\.pal\\skills\\x\\tools\\build.ts deck\n`
    );
    expect(levelOf(dir, "paths")).toBe("pass");
  });

  test("a machine-specific absolute path in a script warns (not error)", () => {
    const dir = fixture(GOOD, {
      "tools/build.ts": 'const VAULT = "/Users/someone/Drive/vault";\n',
    });
    expect(levelOf(dir, "paths.absolute")).toBe("warn");
    expect(lintSkill(dir).errors).toBe(0);
  });

  test("absolute path in SKILL.md body itself is caught", () => {
    const dir = fixture(`${GOOD}\nStore output under /home/someone/out.\n`);
    expect(levelOf(dir, "paths.absolute")).toBe("warn");
  });

  test("portable $HOME and ~ paths do not trigger the absolute-path warning", () => {
    const dir = fixture(GOOD, {
      "tools/build.ts":
        'const P = "~/.pal/x";\nconst Q = process.env.HOME + "/.pal/y";\n',
    });
    expect(levelOf(dir, "paths.absolute")).toBe("pass");
  });

  test("name not matching the folder is an error", () => {
    const dir = resolve(ROOT, "folder-mismatch", "wrong-folder");
    mkdirSync(dir, { recursive: true });
    writeFileSync(resolve(dir, "SKILL.md"), GOOD); // name: good-skill ≠ wrong-folder
    expect(levelOf(dir, "name.folder")).toBe("error");
  });

  test("a file not named exactly SKILL.md is an error", () => {
    const dir = resolve(ROOT, "case-file", "good-skill");
    mkdirSync(dir, { recursive: true });
    writeFileSync(resolve(dir, "skill.md"), GOOD); // lowercase — silently ignored at runtime
    expect(levelOf(dir, "file.name")).toBe("error");
  });
});

const SHIPPED = GOOD.replace(
  "metadata:\n",
  "metadata:\n  source: portable-agent-layer\n"
);

describe("license provenance", () => {
  test("shipped skill with no license and no derived-from warns", () => {
    expect(levelOf(fixture(SHIPPED), "license")).toBe("warn");
  });

  test("shipped skill with a license passes", () => {
    const md = SHIPPED.replace("name: good-skill\n", "name: good-skill\nlicense: MIT\n");
    expect(levelOf(fixture(md), "license")).toBe("pass");
  });

  test("shipped skill that names its origin passes without a license", () => {
    const md = SHIPPED.replace(
      "  source: portable-agent-layer\n",
      "  source: portable-agent-layer\n  derived-from: https://example.com/origin\n"
    );
    expect(levelOf(fixture(md), "license")).toBe("pass");
  });

  test("personal skill is not asked for a license", () => {
    expect(levelOf(fixture(GOOD), "license")).toBeUndefined();
  });
});

describe("resolveSkillDir", () => {
  test("takes a directory that holds a SKILL.md as given", () => {
    const dir = fixture(GOOD);
    expect(resolveSkillDir(dir)).toBe(dir);
  });

  // The bare name is what the reader saw in a --all summary line.
  test("resolves a bare name against the skills directory", () => {
    const home = resolve(ROOT, "resolve-home");
    mkdirSync(resolve(home, "skills", "installed"), { recursive: true });
    writeFileSync(resolve(home, "skills", "installed", "SKILL.md"), GOOD);
    process.env.PAL_HOME = home;
    expect(resolveSkillDir("installed")).toBe(resolve(home, "skills", "installed"));
    delete process.env.PAL_HOME;
  });

  // Falling back to the path keeps the report naming what the caller asked for.
  test("an argument matching neither resolves as a path", () => {
    expect(resolveSkillDir("no-such-skill")).toBe(resolve("no-such-skill"));
  });

  // The usage string promises a directory, and a user types the one they know:
  // `pal cli skill doctor ~/my-skill`. No Windows shell expands that.
  test("expands a leading tilde rather than reading it as a directory name", () => {
    expect(resolveSkillDir("~/no-such-skill")).toBe(resolve(homedir(), "no-such-skill"));
  });

  test("prefers the path over a same-named installed skill", () => {
    const dir = fixture(GOOD);
    const home = resolve(ROOT, "shadow-home");
    mkdirSync(resolve(home, "skills", basename(dir)), { recursive: true });
    writeFileSync(resolve(home, "skills", basename(dir), "SKILL.md"), GOOD);
    process.env.PAL_HOME = home;
    expect(resolveSkillDir(dir)).toBe(dir);
    delete process.env.PAL_HOME;
  });
});

function report(over: Partial<DoctorReport> = {}): DoctorReport {
  return {
    dir: resolve("/skills/my-skill"),
    name: "my-skill",
    findings: [],
    errors: 0,
    warnings: 0,
    ...over,
  };
}

const PASSING = { level: "pass" as const, check: "name", message: "fine" };
const WARNING = { level: "warn" as const, check: "triggers", message: "too few" };
const FAILING = { level: "error" as const, check: "body", message: "too long" };

describe("formatSummary", () => {
  // The name is padded to a fixed column so a --all run reads as a table.
  test("a clean skill is one line naming the folder", () => {
    expect(formatSummary(report({ findings: [PASSING] }))).toBe(
      `✓ ${"my-skill".padEnd(20)} clean`
    );
  });

  // Errors outrank warnings — the line reports the blocking problem, not both.
  test("errors are reported over warnings when both fired", () => {
    const line = formatSummary(
      report({ findings: [FAILING, WARNING], errors: 1, warnings: 1 })
    );
    expect(line).toContain("✗");
    expect(line).toContain("1 error(s): body");
    expect(line).not.toContain("triggers");
  });

  test("warnings are named when nothing errored", () => {
    const line = formatSummary(report({ findings: [WARNING], warnings: 1 }));
    expect(line).toContain("⚠");
    expect(line).toContain("1 warning(s): triggers");
  });

  // The folder is what the reader types back; the frontmatter name may disagree,
  // and that disagreement is itself one of the errors this line reports.
  test("names the folder, not the frontmatter name", () => {
    expect(formatSummary(report({ name: "declared" }))).toContain("my-skill");
  });

  test("lists every check of the reported level", () => {
    const other = { ...FAILING, check: "description" };
    expect(formatSummary(report({ findings: [FAILING, other], errors: 2 }))).toContain(
      "2 error(s): body, description"
    );
  });
});

describe("formatReport", () => {
  test("heads with the name and directory, then one line per finding", () => {
    const lines = formatReport(report({ findings: [PASSING, WARNING] })).split("\n");
    expect(lines[0]).toBe(`skill-doctor: my-skill  —  ${resolve("/skills/my-skill")}`);
    expect(lines[1]).toBe("  ✓ name: fine");
    expect(lines[2]).toBe("  ⚠ triggers: too few");
  });

  test("says so when the frontmatter could not be parsed", () => {
    expect(formatReport(report({ name: null }))).toContain("(unparsed)");
  });

  test("the verdict counts both levels when anything errored", () => {
    const out = formatReport(report({ errors: 2, warnings: 1 }));
    expect(out.endsWith("  FAIL — 2 error(s), 1 warning(s)")).toBe(true);
  });

  test("warnings alone are an OK verdict, not a failure", () => {
    const out = formatReport(report({ warnings: 3 }));
    expect(out.endsWith("  OK with 3 warning(s)")).toBe(true);
    expect(out).not.toContain("FAIL");
  });

  test("a clean report ends on PASS", () => {
    expect(formatReport(report()).endsWith("  PASS — all checks clean")).toBe(true);
  });
});
