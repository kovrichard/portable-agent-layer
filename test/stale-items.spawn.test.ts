import { beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { resolve } from "node:path";
import { readEvents } from "../src/progress/progress-tree";
import { closeStaleItemsOncePerDay } from "../src/progress/stale-daily";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";
import { leftAloneLongEnough, on, SCOPE, statusOf } from "./lib/stale-fixture";
import { freshTestDir } from "./lib/test-home";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
});

const MODULE = resolve(import.meta.dir, "../src/progress/stale-daily.ts");

/** Each waits for the same moment, so they reach the log together. */
function startSession(goAt: number) {
  const script = `
    const { closeStaleItemsOncePerDay } = await import(${JSON.stringify(MODULE)});
    while (Date.now() < ${goAt});
    closeStaleItemsOncePerDay({ now: new Date(${on(5, 14).getTime()}) });
  `;

  return Bun.spawn(["bun", "-e", script], { env: process.env, stderr: "inherit" });
}

test("sessions that start at the same moment close each item once", async () => {
  leftAloneLongEnough();
  closeStaleItemsOncePerDay({ now: on(3, 14) });
  const goAt = Date.now() + 1500;
  await Promise.all(Array.from({ length: 4 }, () => startSession(goAt).exited));
  const closings = readEvents().filter((event) => event.type === "stale");

  expect(closings.filter((event) => event.scope === SCOPE)).toHaveLength(1);
  expect(statusOf("x")).toBe("stale");
});
