import { beforeEach, describe, expect, test } from "bun:test";
import { awaitingNotice, saveAwaiting } from "../src/team/awaiting";
import { saveTeamConfig } from "../src/team/config";
import { freshTestDir } from "./lib/test-home";

let home: string;

beforeEach(() => {
  home = freshTestDir(import.meta.file);
});

const joinTeam = () =>
  saveTeamConfig(home, {
    team: "t1",
    store: { kind: "dir", path: "/x" },
    head: { n: 0, hash: "" },
  });

describe("awaitingNotice", () => {
  test("says nothing outside a team, before a sync, or when nothing waits", () => {
    saveAwaiting(home, "t1", [{ name: "deploy", kind: "skill", version: 2 }]);
    expect(awaitingNotice(home)).toBe("");

    joinTeam();
    saveAwaiting(home, "t1", []);
    expect(awaitingNotice(home)).toBe("");
  });

  test("names each waiting version with the command that reviews it, and leaves approval to the user", () => {
    joinTeam();
    saveAwaiting(home, "t1", [
      { name: "deploy", kind: "skill", version: 2 },
      { name: "helper", kind: "agent", version: 1 },
    ]);

    const notice = awaitingNotice(home).split("\n");
    expect(notice[0]).toBe("## Team skills waiting for approval");
    expect(notice[1]).toContain("never run `pal cli team skill approve` on your own");
    expect(notice.slice(2)).toEqual([
      "- deploy v2: `pal cli team skill review deploy`",
      "- helper v1: `pal cli team agent review helper`",
    ]);
  });
});
