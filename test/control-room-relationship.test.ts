import { beforeEach, describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import {
  addDraft,
  addOpinion,
  decideRule,
  lapseDraft,
  readRules,
} from "../src/opinions/adaptation-rules";
import { appendTurn, type TurnInput } from "../src/opinions/adaptation-turns";
import { ruleEventsPath } from "../src/opinions/rule-effect";
import { renameProject } from "../src/progress/project-rename";
import { writeProject } from "../src/progress/projects";
import { attention } from "../src/tools/control-room/attention";
import { decideFromPage, relationship } from "../src/tools/control-room/relationship";
import { fakeProject } from "./lib/projects-lib-fixture";
import { draftInput, earlierRule } from "./lib/rules";
import { freshTestDir } from "./lib/test-home";

let HOME: string;
const NOW = new Date("2026-10-07T12:00:00Z");

beforeEach(() => {
  HOME = freshTestDir(import.meta.file);
  process.env.PAL_HOME = HOME;
});

const rule = draftInput();

const turn = (over: Partial<TurnInput> = {}): TurnInput => ({
  session: "s1",
  message: "next",
  replyEnd: "Renamed it.",
  reaction: "follow-up",
  issue: "",
  ...over,
});

const at = (iso: string) => new Date(iso);

describe("relationship view", () => {
  test("rules are split into drafts, active and denied, without an earlier PAL's drafts", () => {
    earlierRule({ status: "draft" });
    const draft = addDraft({ ...rule, when: "draft" });
    const active = addDraft({ ...rule, when: "active" });
    const denied = addDraft({ ...rule, when: "denied" });
    decideRule(active.id, "approved");
    decideRule(denied.id, "denied");

    const view = relationship(NOW);

    expect(view.drafts.map((r) => r.id)).toEqual([draft.id]);
    expect(view.active.map((r) => r.id)).toEqual([active.id]);
    expect(view.denied.map((r) => r.id)).toEqual([denied.id]);
  });

  test("an active opinion carries the rate of its kind, a trigger rule does not", () => {
    const opinion = addDraft({ ...rule, when: "opinion" });
    decideRule(opinion.id, "approved");
    earlierRule({ when: "rule" });

    const byWhen = Object.fromEntries(relationship().active.map((r) => [r.when, r]));

    expect(byWhen.opinion.opinionEffect).toMatchObject({
      kind: "unverified-claim",
      verdict: "too-early",
    });
    expect(byWhen.rule.opinionEffect).toBeNull();
  });

  test("an opinion of a renamed project names it as it is called now", () => {
    writeProject(fakeProject({ name: "old", path: undefined, remote: "r" }));
    addOpinion({ when: "here", steering: "s", evidence: [] }, ["old"]);
    addOpinion({ when: "anywhere", steering: "s", evidence: [] });
    renameProject("old", "new");

    expect(relationship(NOW).active.map((r) => [r.when, r.project])).toEqual([
      ["here", "new"],
      ["anywhere", undefined],
    ]);
  });

  test("an active rule carries what it did in the window", () => {
    const active = earlierRule();
    writeFileSync(
      ruleEventsPath(),
      `${JSON.stringify({ ts: "2026-10-07T10:00:00.000Z", rule: active.id, side: "reply", session: "s1", sentBack: true })}\n`
    );
    appendTurn(
      turn({ reaction: "corrected", confirmed: true }),
      at("2026-10-07T10:05:00Z")
    );

    expect(relationship(NOW).active[0].effect).toEqual({
      fired: 1,
      sentBack: 1,
      judged: 1,
      correctedAfter: 1,
    });
  });

  test("an active rule that never fired shows zeros", () => {
    earlierRule();

    expect(relationship(NOW).active[0].effect.fired).toBe(0);
  });

  test("the last 30 days of turns are counted by reaction", () => {
    appendTurn(turn(), at("2026-10-06T10:00:00Z"));
    appendTurn(turn({ reaction: "approved" }), at("2026-10-06T11:00:00Z"));
    appendTurn(
      turn({
        reaction: "corrected",
        confirmed: true,
        issue: "wrong path",
        message: "no",
      }),
      at("2026-10-06T12:00:00Z")
    );
    appendTurn(
      turn({ reaction: "corrected", confirmed: false }),
      at("2026-10-06T13:00:00Z")
    );
    appendTurn(turn(), at("2026-08-01T10:00:00Z"));

    expect(relationship(NOW).turns).toEqual({
      total: 4,
      byReaction: { "follow-up": 1, approved: 1, corrected: 2 },
      confirmedCorrections: 1,
      recentCorrections: [
        { ts: "2026-10-06T12:00:00.000Z", issue: "wrong path", message: "no" },
      ],
    });
  });

  test("a draft names its project as it is called now", () => {
    writeProject(fakeProject({ name: "old", path: undefined, remote: "r" }));
    addDraft({ ...rule, project: "old" });
    renameProject("old", "new");

    expect(relationship(NOW).drafts.map((r) => r.project)).toEqual(["new"]);
  });
});

describe("decideFromPage", () => {
  test("a draft approved, then retired, goes through the CLI's rules", () => {
    const draft = addDraft(rule);

    expect(decideFromPage(draft.id, "approved")).toEqual({ ok: true, changed: true });
    expect(readRules()[0]).toMatchObject({ status: "approved", delivery: "always" });
    expect(decideFromPage(draft.id, "retired")).toEqual({ ok: true, changed: true });
    expect(readRules()[0].status).toBe("retired");
    expect(decideFromPage(draft.id, "retired")).toMatchObject({ ok: false, status: 409 });
  });

  test("a draft nobody answered leaves the page's lists and the bell", () => {
    const draft = addDraft(rule);
    const inBell = () =>
      attention(NOW).items.some((item) => item.id === `rule:${draft.id}`);
    expect(inBell()).toBe(true);
    lapseDraft(draft);

    const { drafts, active, denied } = relationship(NOW);
    expect([drafts, active, denied]).toEqual([[], [], []]);
    expect(inBell()).toBe(false);
  });

  test("a yes to words the project has under its former name adds no double", () => {
    writeProject(fakeProject({ name: "old", path: undefined, remote: "r" }));
    const words = { when: rule.when, steering: rule.steering, evidence: [] };
    const saved = addOpinion(words, ["old"]).rule;
    renameProject("old", "new");
    const draft = addDraft({ ...rule, project: "new" });

    expect(decideFromPage(draft.id, "approved")).toEqual({ ok: true, changed: true });
    expect(relationship(NOW).active.map((r) => r.id)).toEqual([saved.id]);
  });

  test("an unknown id is a 404", () => {
    expect(decideFromPage("nope", "denied")).toMatchObject({ ok: false, status: 404 });
  });

  test("a rule already decided is a 409", () => {
    const draft = addDraft(rule);
    decideRule(draft.id, "denied");

    expect(decideFromPage(draft.id, "approved")).toMatchObject({
      ok: false,
      status: 409,
    });
  });
});
