import { describe, expect, test } from "bun:test";
import type { LoggedEvent } from "../src/bronze/events";
import { shareSettingsOf, sharingRule } from "../src/core/share-rules";
import { previewLines, previewTickets } from "../src/team/share-preview";

const settings = shareSettingsOf({
  share: [
    { remote: "github.com/acmecorp/*", events: ["ticket", "decision"] },
    { project: "ac-docs" },
    { remote: "gitlab.com/ac/**" },
  ],
  never: [{ project: "ac-salaries" }],
});

const ticket = (project: string | null) => ({ type: "ticket", project });

describe("share rules", () => {
  test("default deny: no rule, no project or a type outside the three shares nothing", () => {
    expect(
      sharingRule(ticket("pal"), "github.com/acmecorp/pal", shareSettingsOf({}))
    ).toBeNull();
    expect(sharingRule(ticket(null), "github.com/acmecorp/pal", settings)).toBeNull();
    expect(
      sharingRule(
        { type: "tool_call", project: "pal" },
        "github.com/acmecorp/pal",
        settings
      )
    ).toBeNull();
  });

  test("a remote glob takes company repos, not forks, look-alikes or nested paths", () => {
    expect(sharingRule(ticket("pal"), "github.com/acmecorp/pal", settings)).toBe(0);
    expect(sharingRule(ticket("pal"), "github.com/alex/pal", settings)).toBeNull();
    expect(sharingRule(ticket("x"), "github.com/acmecorp-evil/x", settings)).toBeNull();
    expect(sharingRule(ticket("x"), "github.com/acmecorp/x/y", settings)).toBeNull();
    expect(sharingRule(ticket("x"), "gitlab.com/ac/group/x", settings)).toBe(2);
  });

  test("a rule shares only its own event types", () => {
    const project = { type: "project", project: "pal" };
    expect(sharingRule(project, "github.com/acmecorp/pal", settings)).toBeNull();
    expect(sharingRule({ type: "project", project: "ac-docs" }, null, settings)).toBe(1);
  });

  test("a never entry wins over every rule", () => {
    expect(
      sharingRule(ticket("ac-salaries"), "github.com/acmecorp/salaries", settings)
    ).toBeNull();
  });

  test("malformed settings share nothing", () => {
    expect(
      shareSettingsOf({ share: [{ events: ["ticket"] }, "github.com/*", null] }).share
    ).toEqual([]);
    expect(shareSettingsOf("nonsense")).toEqual({ share: [], never: [] });
  });
});

describe("team preview", () => {
  const change = (
    id: string,
    iscProject: string,
    ticket: string,
    status: string,
    day: number
  ) =>
    ({
      id,
      ts: `2026-12-0${day}T10:00:00.000Z`,
      type: "ticket",
      project: "where-it-was-typed",
      iscProject,
      ticket,
      status,
      at: `2026-12-0${day}T10:00:00.000Z`,
      since: `2026-12-0${day}T10:00:00.000Z`,
    }) as unknown as LoggedEvent;
  const remotes: Record<string, string> = {
    app: "github.com/acmecorp/app",
    api: "github.com/acmecorp/api",
    home: "github.com/alex/home",
  };
  const text = (title: string, body = "") => JSON.stringify({ text: body, title });
  const texts = new Map([
    ["a1", text("Fix login")],
    ["a2", text("Fix login")],
    ["a3", text("Add export")],
    ["b1", text("Rotate key", `token ${"ghp_"}${"a".repeat(36)}`)],
    ["p1", text("Groceries")],
    ["p2", text("Plan trip")],
  ]);
  const preview = () =>
    previewTickets(
      [
        change("a1", "app", "t1", "open", 1),
        change("a2", "app", "t1", "done", 2),
        { ...change("a3", "app", "t2", "open", 3), at: undefined } as LoggedEvent,
        change("b1", "api", "t3", "open", 4),
        change("p1", "home", "t4", "open", 5),
        change("p2", "notes", "t5", "open", 6),
      ],
      texts,
      settings,
      (project) => remotes[project] ?? null
    );

  test("counts tickets per project as publishing decides them, not changes or folders", () => {
    expect(preview().shared).toEqual([{ project: "app", tickets: 2 }]);
    expect(preview().kept).toEqual(["home", "notes"]);
  });

  test("names a ticket holding a credential, which is never uploaded", () => {
    expect(preview().refused).toEqual([
      { project: "api", ticket: "t3", title: "Rotate key", kinds: ["GitHub token"] },
    ]);
  });

  test("prints sections a person can read, newest ticket first, each with its last state", () => {
    expect(previewLines(preview(), 30)).toEqual([
      "If sharing had been on for the last 30 days, the team would have received:",
      "",
      "  app  2 tickets",
      "",
      "Kept private: tickets of 2 other projects (home, notes).",
      "",
      "Passwords, API keys and tokens: found in 1 ticket, which is never uploaded:",
      "  api t3 (GitHub token): Rotate key",
      "",
      "Latest tickets the team would have received:",
      "  2026-12-03  app  t2  open  Add export",
      "  2026-12-02  app  t1  done  Fix login",
    ]);
  });

  test("an empty window says so in one line", () => {
    expect(
      previewLines(
        previewTickets([], new Map(), settings, () => null),
        7
      )
    ).toEqual([
      "If sharing had been on for the last 7 days, the team would have received no tickets.",
      "",
      "Passwords, API keys and tokens: none found. A ticket holding one is never uploaded.",
    ]);
  });
});
