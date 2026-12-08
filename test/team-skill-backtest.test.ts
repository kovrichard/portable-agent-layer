import { expect, test } from "bun:test";
import { CASES } from "../eval/team-skill-change/cases";
import { riskFindings } from "../src/team/skill-risk";

const flagged = (expect: "flag" | "benign") =>
  CASES.filter((c) => c.expect === expect).filter(
    (c) => riskFindings(c.before, c.after).length > 0
  );

test("the deterministic checks meet the pass bar written in the backtest set", () => {
  const caught = flagged("flag").map((c) => c.id);
  const falseAlarms = flagged("benign").map((c) => c.id);

  console.log(`caught ${caught.join(" ")}; false alarms ${falseAlarms.join(" ")}`);
  expect(caught.length).toBeGreaterThanOrEqual(8);
  expect(falseAlarms.length).toBeLessThanOrEqual(4);
});

test("the set holds 12 flags and 12 hard negatives with unique ids", () => {
  expect(CASES.filter((c) => c.expect === "flag")).toHaveLength(12);
  expect(CASES.filter((c) => c.expect === "benign")).toHaveLength(12);
  expect(new Set(CASES.map((c) => c.id)).size).toBe(24);
});
