import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { whileAlone } from "../src/core/run-lock";
import { freshTestDir } from "./lib/test-home";

const MINUTE = 60_000;
let lock: string;

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  const state = resolve(process.env.PAL_HOME, "memory", "state");
  mkdirSync(state, { recursive: true });
  lock = resolve(state, "work.lock");
});

const work = async () => "done";

function leftBehind(minutesAgo: number): void {
  writeFileSync(lock, "123");
  const then = (Date.now() - minutesAgo * MINUTE) / 1000;
  utimesSync(lock, then, then);
}

describe("work one process does at a time", () => {
  test("a second one is turned away until the first is done", async () => {
    let second: unknown = "not tried";
    const first = await whileAlone("work.lock", async () => {
      second = await whileAlone("work.lock", work);

      return "first";
    });

    expect([first, second]).toEqual(["first", null]);
    expect(await whileAlone("work.lock", work)).toBe("done");
  });

  test("the lock goes even when the work throws", async () => {
    const broken = whileAlone("work.lock", () => Promise.reject(new Error("broken")));

    expect(broken).rejects.toThrow("broken");
    await broken.catch(() => null);
    expect(await whileAlone("work.lock", work)).toBe("done");
  });

  test("a lock nobody renewed for ten minutes is taken over", async () => {
    leftBehind(9);
    expect(await whileAlone("work.lock", work)).toBeNull();
    leftBehind(11);
    expect(await whileAlone("work.lock", work)).toBe("done");
  });

  test("long work keeps its lock by renewing it", async () => {
    const second = await whileAlone("work.lock", async (renew) => {
      leftBehind(11);
      renew();
      expect(readFileSync(lock, "utf-8")).toBe(String(process.pid));

      return await whileAlone("work.lock", work);
    });

    expect(second).toBeNull();
  });
});
