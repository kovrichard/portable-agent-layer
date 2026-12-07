import { describe, expect, test } from "bun:test";
import { type PreviewEvent, previewShare } from "../src/team/share-preview";
import { shareSettingsOf, sharingRule } from "../src/team/share-rules";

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
  const event = (id: string, project: string | null, type = "ticket"): PreviewEvent => ({
    id,
    ts: "2026-12-01T10:00:00.000Z",
    type,
    project,
    fields: { ticket: id },
  });
  const remotes: Record<string, string> = {
    pal: "github.com/acmecorp/pal",
    home: "github.com/alex/home",
  };

  test("counts what each rule shares, names what is withheld, and finds credentials", () => {
    const texts: Record<string, string> = { b: `token ${"ghp_"}${"a".repeat(36)}` };
    const preview = previewShare(
      [event("a", "pal"), event("b", "pal"), event("c", "home"), event("d", null)],
      (id) => texts[id] ?? "",
      (project) => remotes[project] ?? null,
      settings
    );

    expect(preview.perRule).toEqual([2, 0, 0]);
    expect(preview.shared.map((s) => s.event.id)).toEqual(["a", "b"]);
    expect([...preview.withheld.entries()]).toEqual([
      ["home", 1],
      ["(no project)", 1],
    ]);
    expect(preview.secrets.map((s) => s.id)).toEqual(["b"]);
  });
});
