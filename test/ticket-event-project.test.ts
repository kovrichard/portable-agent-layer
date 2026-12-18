import { beforeEach, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { eventsSince, type LoggedEvent } from "../src/bronze/events";
import { previewEvent } from "../src/cli/team-share";
import { recordTicketLine } from "../src/progress/ticket-events";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  const dir = freshTestDir(import.meta.file);
  process.env.PAL_HOME = resolve(dir, "home");
  mkdirSync(process.env.PAL_HOME, { recursive: true });
  writeFileSync(
    resolve(process.env.PAL_HOME, "bindings.json"),
    JSON.stringify({ elsewhere: process.cwd() })
  );
});

test("a ticket event's project is the ticket's own, not the folder's it was written in", () => {
  recordTicketLine(
    "demo",
    JSON.stringify({ ticket: "ab12", status: "open", at: "2026-12-18T10:00:00.000Z" })
  );

  expect(eventsSince("ticket", new Date(0)).map((e) => e.project)).toEqual(["demo"]);
});

test("the share preview files an older ticket event under its ticket's project", () => {
  const older = {
    id: "e1",
    ts: "2026-12-18T10:00:00.000Z",
    type: "ticket",
    project: "elsewhere",
    iscProject: "demo",
  } as unknown as LoggedEvent;

  expect(previewEvent(older).project).toBe("demo");
  expect(previewEvent({ ...older, type: "decision" }).project).toBe("elsewhere");
});
