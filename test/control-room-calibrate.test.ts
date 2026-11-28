import { beforeEach, describe, expect, test } from "bun:test";
import { formatScore, runCalibrate } from "../src/cli/calibrate";
import { appendTurn } from "../src/opinions/adaptation-turns";
import { calibrationLabels } from "../src/opinions/calibration";
import type { CalibrationScore } from "../src/opinions/calibration-score";
import { calibrateRead, calibrateWrite } from "../src/tools/control-room/calibrate";
import { captureConsole } from "./lib/console-capture";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
});

const post = (body: unknown) =>
  calibrateWrite(
    new Request("http://x/api/calibrate", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  );

describe("the Calibrate page's calls", () => {
  test("serves the next card of the correction-check deck by default", async () => {
    appendTurn({
      session: "s",
      message: "m",
      replyEnd: "r",
      reaction: "follow-up",
      issue: "",
    });

    const view = await calibrateRead(new URL("http://x/api/calibrate")).json();

    expect(view.deck).toBe("correction-check");
    expect(view.card.message).toBe("m");
  });

  test("refuses an unknown deck", async () => {
    const response = calibrateRead(new URL("http://x/api/calibrate?deck=nope"));

    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("correction-check");
  });

  test("records a label as the deck's answer for the item", async () => {
    const response = await post({ deck: "correction-check", item: "s t", answer: "not" });

    expect(response.status).toBe(200);
    expect(calibrationLabels("correction-check").get("s t")).toBe("not");
  });

  test.each([
    ["no JSON", "{"],
    ["an unknown deck", { deck: "nope", item: "i", answer: "not" }],
    ["no item", { deck: "correction-check", item: "", answer: "not" }],
    ["an unknown answer", { deck: "correction-check", item: "i", answer: "maybe" }],
  ])("refuses %s", async (_, body) => {
    const response = await post(body);

    expect(response.status).toBe(400);
    expect(calibrationLabels("correction-check").size).toBe(0);
  });

  test.each([
    [{ deck: "nope", item: "i", answer: "not" }, "deck must be one of correction-check"],
    [{ deck: "correction-check", item: 5, answer: "not" }, "item is required"],
    [
      { deck: "correction-check", item: "i", answer: "maybe" },
      "answer must be correction, not, skip or undone",
    ],
  ])("says what is wrong with %p", async (body, message) => {
    expect((await (await post(body)).json()).error).toBe(message);
  });

  test("says when the body is not JSON", async () => {
    expect((await (await post("{")).json()).error).toBe("expected a JSON body");
  });

  test("echoes the recorded label", async () => {
    const body = { deck: "correction-check", item: "s t", answer: "skip" };

    expect(await (await post(body)).json()).toEqual(body);
  });
});

const SCORE: CalibrationScore = {
  deck: "correction-check",
  split: "test",
  cases: 20,
  corrections: 4,
  thresholds: { low: 0.3, high: 0.8 },
  pipeline: { precision: 0.3, recall: 1, f1: 0.46 },
  jev: { precision: 0.5, recall: 0.75, f1: 0.6 },
  cascade: null,
  jevAloneShare: 0.42,
  jevAloneWrong: 1,
};

async function cli(args: string[]): Promise<{ code: number; stdout: string }> {
  const output = captureConsole();

  try {
    const code = await runCalibrate(args);

    return { code, stdout: output.log.join("\n") };
  } finally {
    output.restore();
  }
}

describe("pal cli calibrate", () => {
  test("formats a score as one line per judge", () => {
    expect(formatScore(SCORE)).toBe(
      [
        "correction-check, test split: 20 labelled cases, 4 corrections; cascade band 0.3–0.8",
        "pipeline  precision 0.3  recall 1  F1 0.46",
        "jev@0.5   precision 0.5  recall 0.75  F1 0.6",
        "cascade   no Jev answers matched",
        "Jev decides alone on 42% of weighted calls, wrong on 1",
      ].join("\n")
    );
  });

  test("leaves out the Jev-alone line when Jev never answered", () => {
    expect(formatScore({ ...SCORE, jevAloneShare: null }).split("\n")).toHaveLength(4);
  });

  test("accepts the band's edges and an explicit validation split", async () => {
    const out = await cli([
      "score",
      "correction-check",
      "--split",
      "validation",
      "--low",
      "0",
      "--high",
      "1",
    ]);

    expect(out.code).toBe(0);
    expect(out.stdout).toContain("validation split");
    expect(out.stdout).toContain("band 0–1");
  });

  test.each([
    [["score", "reaction"], "deck must be one of correction-check"],
    [
      ["score", "correction-check", "--split", "train"],
      "--split must be test or validation",
    ],
    [["score", "correction-check", "--low=-0.1"], "--low must be a number from 0 to 1"],
    [
      ["score", "correction-check", "--high", "1.1"],
      "--high must be a number from 0 to 1",
    ],
  ])("explains why it refuses %p", async (args, message) => {
    const output = captureConsole();

    try {
      await runCalibrate(args);
    } finally {
      output.restore();
    }

    expect(output.error.join("\n")).toContain(message);
  });

  test("scores the validation split by default", async () => {
    const out = await cli(["score", "correction-check"]);

    expect(out.code).toBe(0);
    expect(out.stdout).toContain("validation split: 0 labelled cases");
    expect(out.stdout).toContain("band 0.3–0.8");
  });

  test("prints JSON with --json and takes the split and band", async () => {
    const out = await cli([
      "score",
      "correction-check",
      "--split",
      "test",
      "--low",
      "0.2",
      "--high",
      "0.9",
      "--json",
    ]);

    expect(JSON.parse(out.stdout)).toMatchObject({
      split: "test",
      thresholds: { low: 0.2, high: 0.9 },
    });
  });

  test.each([
    [["score", "reaction"]],
    [["score", "correction-check", "--split", "train"]],
    [["score", "correction-check", "--low", "2"]],
    [["score", "correction-check", "--high", "x"]],
  ])("refuses %p", async (args) => {
    const out = await cli(args);

    expect(out.code).toBe(1);
    expect(out.stdout).toBe("");
  });
});
