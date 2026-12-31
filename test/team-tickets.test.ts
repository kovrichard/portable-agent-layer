import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { LoggedEvent } from "../src/bronze/events";
import { reload } from "../src/core/settings";
import { appendTeamEvent, streamFile } from "../src/team/team-bronze";
import {
  publishedTicketEvents,
  sharedTicketsFor,
  ticketsToShare,
} from "../src/team/team-tickets";
import { freshTestDir } from "./lib/test-home";

const TEAM = "f".repeat(32);
const ME = "a".repeat(32);
const TEAMMATE = "b".repeat(32);
const APP = "github.com/acme/app";
let home: string;

beforeEach(() => {
  home = resolve(freshTestDir(import.meta.file), "home");
  process.env.PAL_HOME = home;
  reload();
});

const rules = { share: [{ remote: "github.com/acme/*" }], never: [] };

const remotes: Record<string, string> = {
  app: "git@github.com:acme/app.git",
  private: "github.com/alex/diary",
};
const remoteOf = (project: string) => remotes[project] ?? null;

function ticketEvent(id: string, iscProject: string, cwdProject: string): LoggedEvent {
  return {
    id,
    ts: "2026-12-18T10:00:00.000Z",
    type: "ticket",
    project: cwdProject,
    iscProject,
    ticket: `t${id}`,
    status: "open",
    at: "2026-12-18T10:00:00.000Z",
    since: "2026-12-18T10:00:00.000Z",
  } as unknown as LoggedEvent;
}

const texts = (...ids: string[]) =>
  new Map(
    ids.map((id) => [id, JSON.stringify({ text: `text ${id}`, title: `title ${id}` })])
  );

describe("ticketsToShare", () => {
  test("shares a ticket of a project the rules name, with its normalized remote and text", () => {
    const shared = ticketsToShare(
      [ticketEvent("e1", "app", "app")],
      texts("e1"),
      rules,
      remoteOf,
      new Set()
    );

    expect(shared).toEqual([
      {
        fields: {
          bronzeId: "e1",
          remote: APP,
          ticket: "te1",
          status: "open",
          at: "2026-12-18T10:00:00.000Z",
          since: "2026-12-18T10:00:00.000Z",
        },
        content: { text: "text e1", title: "title e1" },
      },
    ]);
  });

  test("decides by the ticket's project, never the folder it was filed from", () => {
    const filedFromApp = ticketEvent("e2", "private", "app");

    expect(
      ticketsToShare([filedFromApp], texts("e2"), rules, remoteOf, new Set())
    ).toEqual([]);
  });

  test("an idea stays private until it is promoted to an open ticket", () => {
    const idea = { ...ticketEvent("e5", "app", "app"), status: "idea" } as LoggedEvent;
    const promoted = { ...ticketEvent("e6", "app", "app"), ticket: "te5" } as LoggedEvent;

    expect(
      ticketsToShare([idea, promoted], texts("e5", "e6"), rules, remoteOf, new Set()).map(
        (t) => [t.fields.bronzeId, t.fields.status]
      )
    ).toEqual([["e6", "open"]]);
  });

  test("skips what is already published and projects without a remote", () => {
    const events = [
      ticketEvent("e3", "app", "app"),
      ticketEvent("e4", "nowhere", "nowhere"),
    ];
    const withNowhere = { share: [{ project: "nowhere" }, ...rules.share], never: [] };

    expect(
      ticketsToShare(events, texts("e3", "e4"), withNowhere, remoteOf, new Set(["e3"]))
    ).toEqual([]);
  });

  test("a project under never stays home whatever rule names it", () => {
    const never = { ...rules, never: ["app"] };

    expect(
      ticketsToShare(
        [ticketEvent("e5", "app", "app")],
        texts("e5"),
        never,
        remoteOf,
        new Set()
      )
    ).toEqual([]);
  });
});

function teammateWrote(
  fields: Record<string, unknown>,
  content: Record<string, unknown>
): void {
  const file = streamFile(home, TEAM, TEAMMATE, "m1");
  mkdirSync(dirname(file), { recursive: true });
  const ts = String(fields.at);
  writeFileSync(
    file,
    `${JSON.stringify({ id: `${ts}-${fields.ticket}`, ts, type: "ticket", member: TEAMMATE, stream: "m1", fields, content })}\n`,
    { flag: "a" }
  );
}

function named(member: string, name: string): void {
  const file = streamFile(home, TEAM, member, `n-${member.slice(0, 2)}`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    `${JSON.stringify({ id: `n${member}`, ts: "2026-12-01T00:00:00.000Z", type: "member_named", member, stream: `n-${member.slice(0, 2)}`, fields: { name } })}\n`,
    { flag: "a" }
  );
}

describe("sharedTicketsFor", () => {
  const opened = {
    remote: APP,
    ticket: "q7w2abcd",
    status: "open",
    at: "2026-12-18T09:00:00.000Z",
    since: "2026-12-18T09:00:00.000Z",
  };

  test("brings in a teammate's tickets of the same repository, however it was cloned, by name", () => {
    named(TEAMMATE, "Nora");
    teammateWrote(opened, { text: "fix the deploy", title: "Deploy" });
    teammateWrote(
      { ...opened, remote: "github.com/acme/other", ticket: "zzzzzzzz" },
      { text: "elsewhere" }
    );

    expect(
      sharedTicketsFor(
        home,
        { team: TEAM, member: ME },
        "https://github.com/acme/app.git"
      )
    ).toEqual({
      states: [
        {
          state: {
            at: opened.at,
            ticket: "q7w2abcd",
            status: "open",
            title: "Deploy",
            text: "fix the deploy",
            since: opened.since,
          },
          by: "Nora",
        },
      ],
      openedBy: new Map([["q7w2abcd", "Nora"]]),
    });
  });

  test("your own published tickets stay yours: not brought in, and opened by nobody else", () => {
    appendTeamEvent(
      home,
      { team: TEAM, member: ME },
      "ticket",
      { ...opened, ticket: "k9x4abcd", bronzeId: "e9" },
      { text: "mine" }
    );
    teammateWrote(
      { ...opened, ticket: "k9x4abcd", at: "2026-12-18T11:00:00.000Z", status: "done" },
      { text: "mine" }
    );

    const shared = sharedTicketsFor(home, { team: TEAM, member: ME }, APP);

    expect(shared.states.map((s) => [s.state.ticket, s.by])).toEqual([
      ["k9x4abcd", TEAMMATE.slice(0, 8)],
    ]);
    expect(shared.openedBy.size).toBe(0);
    expect(publishedTicketEvents(home, { team: TEAM, member: ME })).toEqual(
      new Set(["e9"])
    );
  });
});
