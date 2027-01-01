import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { runRule } from "../src/cli/rule";
import {
  addDraft,
  type DraftInput,
  decideRule,
  isOpinion,
  lapseDraft,
  readRules,
} from "../src/opinions/adaptation-rules";
import { writeProject } from "../src/progress/projects";
import { fakeProject } from "./lib/projects-lib-fixture";
import { draftInput, earlierRule } from "./lib/rules";
import { freshTestDir } from "./lib/test-home";

let HOME: string;
let printed: string[];
let logSpy: ReturnType<typeof spyOn> | undefined;
let errSpy: ReturnType<typeof spyOn> | undefined;

beforeEach(() => {
  logSpy?.mockRestore();
  errSpy?.mockRestore();
  HOME = freshTestDir(import.meta.file);
  process.env.PAL_HOME = HOME;
  printed = [];
  logSpy = spyOn(console, "log").mockImplementation((...a) => printed.push(a.join(" ")));
  errSpy = spyOn(console, "error").mockImplementation((...a) =>
    printed.push(a.join(" "))
  );
});

const seed = (when: string, over: Partial<DraftInput> = {}) =>
  addDraft(
    draftInput({
      when,
      steering: "Show the evidence.",
      evidence: ["Claimed done without a test run."],
      ...over,
    })
  );

describe("pal cli rule list", () => {
  test("shows drafts with their id, situation and steering", async () => {
    const rule = seed("Claiming work is finished");

    expect(await runRule(["list"])).toBe(0);
    const out = printed.join("\n");
    expect(out).toContain(rule.id);
    expect(out).toContain("Claiming work is finished");
    expect(out).toContain("Show the evidence.");
  });

  test("shows a draft's scope, its evidence and both answers, which go once it is decided", async () => {
    writeProject(fakeProject({ name: "shop", path: undefined, remote: "r" }));
    const { id } = seed("Claiming work is finished", { project: "shop" });
    const block = () => printed.join("\n").split("\n\n")[0].split("\n");
    const facts = [
      "  steering: Show the evidence.",
      "  scope: project shop",
      "  kind: unverified-claim",
      "  drafted from: 12 of the newest 20 corrections of its kind",
      "  evidence: Claimed done without a test run.",
    ];

    expect(await runRule(["list"])).toBe(0);
    expect(block()).toEqual([
      `${id}  [draft]  Claiming work is finished`,
      ...facts,
      `  accept: pal cli rule approve ${id}`,
      `  refuse: pal cli rule deny ${id}`,
    ]);
    decideRule(id, "denied");
    printed = [];
    expect(await runRule(["list", "--all"])).toBe(0);
    expect(block()).toEqual([`${id}  [denied]  Claiming work is finished`, ...facts]);
  });

  test("leaves out the drafts of an earlier PAL, and --all shows them as set aside", async () => {
    const { id } = earlierRule({ status: "draft" });

    await runRule(["list"]);
    expect(printed.join("\n")).toStartWith("No drafts waiting.");
    printed = [];
    await runRule(["list", "--all"]);
    expect(printed.join("\n").split("\n")).toContain(
      `${id}  [set-aside]  Claiming tests pass`
    );
    expect(printed.join("\n")).not.toContain("  accept:");
  });

  test("shows the trigger of an earlier PAL's rule, its check and where it fired", async () => {
    earlierRule({
      check: "The reply quotes a test run.",
      proof: { firedCorrections: 2, corrections: 3, firedOrdinary: 1, ordinary: 43 },
    });

    await runRule(["list", "--all"]);
    const out = printed.join("\n");
    expect(out).toContain("trigger (reply): tests? pass");
    expect(out).toContain("check: The reply quotes a test run.");
    expect(out).toContain("proof: fired on 2/3 corrections, 1/43 ordinary turns");
  });

  test("hides decided rules unless --all is given", async () => {
    const rule = seed("Claiming work is finished");
    await runRule(["deny", rule.id]);
    printed = [];

    await runRule(["list"]);
    expect(printed.join("\n")).not.toContain(rule.id);

    await runRule(["list", "--all"]);
    expect(printed.join("\n")).toContain(rule.id);
  });

  test("--json prints the rules as JSON", async () => {
    const rule = seed("Claiming work is finished");

    await runRule(["list", "--json"]);
    expect(JSON.parse(printed.join("\n"))).toEqual([rule]);
  });
});

describe("pal cli rule approve / deny", () => {
  test.each(["approve", "opinion"])(
    "%s makes the draft an opinion and says where it applies",
    async (command) => {
      const everywhere = seed("Claiming work is finished");
      const inShop = seed("Naming a file", { project: "shop" });

      expect(await runRule([command, everywhere.id])).toBe(0);
      expect(await runRule([command, inShop.id])).toBe(0);
      expect(printed.map((text) => text.split("\n")[0])).toEqual([
        `Rule ${everywhere.id} approved, applies everywhere: Claiming work is finished`,
        `Rule ${inShop.id} approved, applies in project shop only: Naming a file`,
      ]);
      expect(readRules().filter(isOpinion)).toHaveLength(2);
    }
  );

  test("approve says when an opinion already says it, and keeps the one", async () => {
    await runRule([
      "add-opinion",
      "--when",
      "Naming a file",
      "--steering",
      "Show the evidence.",
    ]);
    const [{ id: saved }] = readRules();
    const { id } = seed("Naming a file");
    printed = [];

    expect(await runRule(["approve", id])).toBe(0);
    expect(printed.join("\n").split("\n").slice(0, 3)).toEqual([
      `Draft ${id} says what an opinion already says, so it adds none.`,
      `Rule ${saved} was already saved, applies everywhere: Naming a file`,
      expect.stringMatching(/^Standing rules per session: 1 \(about \d+ tokens\)/),
    ]);
    expect(readRules().map((r) => r.id)).toEqual([saved]);
  });

  test("a lapsed draft leaves the list, and --all shows it with both answers", async () => {
    const draft = seed("Claiming work is finished");
    lapseDraft(draft);

    await runRule(["list"]);
    expect(printed.join("\n")).toStartWith("No drafts waiting.");
    printed = [];
    await runRule(["list", "--all"]);
    const lines = printed.join("\n").split("\n");
    expect(lines).toContain(`${draft.id}  [lapsed]  Claiming work is finished`);
    expect(lines).toContain(`  accept: pal cli rule approve ${draft.id}`);
  });

  test("deny records the denial", async () => {
    const rule = seed("Claiming work is finished");

    expect(await runRule(["deny", rule.id])).toBe(0);
    expect(readRules()[0].status).toBe("denied");
  });

  test("an unknown id fails with the reason", async () => {
    expect(await runRule(["approve", "nope"])).toBe(1);
    expect(printed.join("\n")).toContain("No rule with id nope");
  });

  test("a missing id fails", async () => {
    expect(await runRule(["approve"])).toBe(1);
  });
});

describe("pal cli rule opinions", () => {
  const addArgs = [
    "add-opinion",
    "--kind",
    "status-quo-bias",
    "--when",
    "Designing a system",
    "--steering",
    "Treat the current setup as a choice.",
  ];

  test("add-opinion stores an approved opinion, and list --all shows its effect", async () => {
    expect(
      await runRule([...addArgs, "--evidence", "Kept a dev dependency as a reason"])
    ).toBe(0);
    const [rule] = readRules();
    expect(rule).toMatchObject({
      kind: "status-quo-bias",
      evidence: ["Kept a dev dependency as a reason"],
    });
    expect(printed[0].split("\n")[0]).toBe(
      `Rule ${rule.id} saved, applies everywhere: Designing a system`
    );

    await runRule(["list", "--all"]);
    const out = printed.join("\n");
    expect(out).toContain(`${rule.id}  [opinion]  Designing a system`);
    expect(out).toContain("  kind: status-quo-bias");
    expect(out).toContain(
      [
        "  effect: 0 in 0 turns before (0.0/100), 0 in 0 after (0.0/100) (too-early)",
        "  other kinds: 0 in 0 turns before (0.0/100), 0 in 0 after (0.0/100)",
      ].join("\n")
    );
    expect(out).not.toContain("trigger");
  });

  test("add-opinion refuses an unknown kind and a missing field", async () => {
    expect(await runRule([...addArgs.slice(0, 2), "vibes", ...addArgs.slice(3)])).toBe(1);
    expect(printed.join("\n")).toContain("--kind must be one of missed-the-question");
    expect(await runRule(addArgs.slice(0, 5))).toBe(1);
    expect(printed.join("\n")).toContain("--steering is required");
    expect(readRules()).toEqual([]);
  });

  test("add-opinion takes a rule without a kind, and lists it without an effect", async () => {
    const { length: total } = addArgs;

    expect(await runRule([addArgs[0], ...addArgs.slice(3, total)])).toBe(0);
    expect(readRules()[0]).not.toHaveProperty("kind");
    await runRule(["list", "--all"]);
    expect(printed.join("\n")).not.toContain("effect:");
  });

  test("an exact repeat says it is already saved and exits 0", async () => {
    await runRule(addArgs);
    const [first] = readRules();
    printed = [];

    expect(await runRule(addArgs)).toBe(0);
    expect(printed[0].split("\n")[0]).toBe(
      `Rule ${first.id} was already saved, applies everywhere: Designing a system`
    );
    expect(readRules()).toHaveLength(1);
  });

  test("retire ends an approved rule", async () => {
    const rule = seed("Claiming work is finished");
    await runRule(["approve", rule.id]);

    expect(await runRule(["retire", rule.id])).toBe(0);
    expect(printed.at(-1)).toBe(`Rule ${rule.id} retired: Claiming work is finished`);
    expect(await runRule(["retire", rule.id])).toBe(1);
  });
});
