import { beforeEach, expect, test } from "bun:test";
import { appendEvent } from "../src/bronze/events";
import type { Turn } from "../src/opinions/adaptation-turns";
import { writeProject } from "../src/progress/projects";
import { projectsOfTurns } from "../src/progress/turn-projects";
import { fakeProject } from "./lib/projects-lib-fixture";
import { freshTestDir } from "./lib/test-home";

const at = (minute: number, ms = 0) =>
  new Date(Date.UTC(2026, 9, 1, 10, minute, 0, ms)).toISOString();

const turn = (session: string, minute: number): Turn => ({
  ts: at(minute),
  session,
  message: "no",
  replyEnd: "Done.",
  reaction: "corrected",
  issue: "wrong",
});

const logged = (session: string, project: string | null, ts: string) =>
  appendEvent("turn", {}, { session, project, ts });

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);

  for (const name of ["shop", "blog"])
    writeProject(fakeProject({ name, path: undefined, remote: "r" }));
});

test("a turn belongs to the project its own message was sent from", () => {
  logged("moving", "shop", at(0, 40));
  logged("moving", "blog", at(30, 40));
  logged("other", "blog", at(1));

  expect(projectsOfTurns([turn("moving", 0), turn("moving", 30)])).toEqual([
    "shop",
    "blog",
  ]);
});

test("two sessions in two projects at the same moment keep their own", () => {
  logged("a", "shop", at(0, 90));
  logged("b", "blog", at(0, 10));
  logged("a", "shop", at(1, 10));
  logged("b", "blog", at(1, 90));

  expect(
    projectsOfTurns([turn("a", 0), turn("b", 0), turn("a", 1), turn("b", 1)])
  ).toEqual(["shop", "blog", "shop", "blog"]);
});

test("the message may have been logged a moment before the turn", () => {
  logged("early", "shop", new Date(Date.parse(at(0)) - 5).toISOString());

  expect(projectsOfTurns([turn("early", 0)])).toEqual(["shop"]);
});

test("no project, an unknown one or an unknown session is none", () => {
  logged("outside", null, at(0));
  logged("gone", "deleted", at(0));

  expect(
    projectsOfTurns([turn("outside", 0), turn("gone", 0), turn("unheard", 0)])
  ).toEqual([null, null, null]);
  expect(projectsOfTurns([])).toEqual([]);
});
