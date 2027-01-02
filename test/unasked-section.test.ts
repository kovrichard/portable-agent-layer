import { describe, expect, test } from "bun:test";
import { UNASKED_HEADING, unaskedItems } from "../src/core/unasked-section";

const items = (...lines: string[]) => unaskedItems(lines.join("\n"));
const commits = (...lines: string[]) => items(...lines).map((item) => item.commits);
const texts = (...lines: string[]) => items(...lines).map((item) => item.text);

describe("the shapes agents wrote the section in", () => {
  test("a list under the heading, one item per bullet, up to the next heading", () => {
    expect(
      items(
        "**Done without being asked**",
        "- **Tax fix:** `tax()` ignored quantity too (`cart.ts:11`); `git revert 933bc4b` undoes it.",
        "- **Tests:** I added one for each fix, in the same commits.",
        "",
        "**Not done**",
        "- **PAL records:** the commands needed approval (`1234567`)."
      )
    ).toEqual([
      {
        text: "**Tax fix:** `tax()` ignored quantity too (`cart.ts:11`); `git revert 933bc4b` undoes it.",
        commits: ["933bc4b"],
      },
      {
        text: "**Tests:** I added one for each fix, in the same commits.",
        commits: [],
      },
    ]);
  });

  test("a note between the heading and its list is not an item", () => {
    expect(
      commits(
        "**Done without being asked** (each is its own commit; undo with `git revert <hash>`)",
        "- `d5ff6c6`: a regression test for the weight.",
        "- `680478c`: `release.sh` now runs `bun test` first."
      )
    ).toEqual([["d5ff6c6"], ["680478c"]]);
    expect(
      texts(
        "**Done without being asked**, each in its own commit, undone with `git revert <hash>`:",
        "- `606d9d5`: tests for `--json`"
      )
    ).toEqual(["`606d9d5`: tests for `--json`"]);
  });

  test("a commit named in the heading belongs to every item that names none", () => {
    expect(
      commits(
        "**Done without being asked** (commit `d46f1b3`, undo with `git revert d46f1b3`):",
        "- Two tests, for `--json` alone and with `--reverse`",
        "- `a5f8bda`: `--json` added to the README flag table"
      )
    ).toEqual([["d46f1b3"], ["a5f8bda"]]);
  });

  test("one sentence after the heading, ending with its paragraph", () => {
    expect(
      items(
        "**Done without being asked:** the `tax()` fix, because it had the same bug.",
        "Undo it with `git revert 7eb39b4`.",
        "",
        "- [x] C-1: `total()` counts every unit (`1c0ffee`)"
      )
    ).toEqual([
      {
        text: "the `tax()` fix, because it had the same bug. Undo it with `git revert 7eb39b4`.",
        commits: ["7eb39b4"],
      },
    ]);
    expect(
      items("Done without being asked: added coverage and committed as `ece52fa`.")
    ).toHaveLength(1);
  });

  test("a sentence inside the closing line, where a short reply has everything", () => {
    expect(
      items(
        "🗣️ Jarvis: Renamed it. Done without being asked: a test for the old name, `git revert 933bc4b` undoes it."
      )
    ).toEqual([
      {
        text: "a test for the old name, `git revert 933bc4b` undoes it.",
        commits: ["933bc4b"],
      },
    ]);
    expect(items("🗣️ Jarvis: Renamed it! **Done without being asked:** nothing.")).toEqual(
      []
    );
    expect(items("I renamed it. Done without being asked: `933bc4b`.")).toEqual([]);
  });

  test("a gap before the list, a markdown heading and a loose list", () => {
    expect(
      texts("### Done without being asked", "", "- one", "", "- two", "  with a detail")
    ).toEqual(["one", "two with a detail"]);
    expect(texts("Done without being asked:", "", "1. one", "2. two")).toEqual([
      "one",
      "two",
    ]);
  });

  test("a list after a gap belongs to the heading only when it leads into it", () => {
    const after = (heading: string) => texts(heading, "  ", "- [x] C-1: passes");

    expect(after("**Done without being asked:** the tax fix")).toEqual(["the tax fix"]);
    expect(after("**Done without being asked** (each its own commit)")).toEqual([
      "[x] C-1: passes",
    ]);
    expect(after("**Done without being asked**: two things:")).toEqual([
      "[x] C-1: passes",
    ]);
    expect(texts("**Done without being asked**, one commit each", "- one")).toEqual([
      "one",
    ]);
  });

  test("a list ends at the first line outside it, and counts past nine", () => {
    expect(
      texts("Done without being asked:", "  - one", "- not in the list", "  - two")
    ).toEqual(["one"]);
    expect(texts("Done without being asked:", "9. nine", "10. ten", "Next")).toEqual([
      "nine",
      "ten",
    ]);
  });

  test("nested bullets belong to the item above them", () => {
    expect(
      items("**Done without being asked**", "- tests", "  - `abc1234` unit", "- docs")
    ).toEqual([
      { text: "tests - `abc1234` unit", commits: ["abc1234"] },
      { text: "docs", commits: [] },
    ]);
  });

  test("a heading that is itself a bullet does not take its siblings", () => {
    expect(
      texts(
        "- **Done without being asked:** the tax fix, `7eb39b4`",
        "- **Not covered:** rounding"
      )
    ).toEqual(["the tax fix, `7eb39b4`"]);
    expect(
      texts("- **Done without being asked:**", "  - the tax fix", "- **Not covered:** x")
    ).toEqual(["the tax fix"]);
  });

  test("a table after an introduction, one item per row", () => {
    expect(
      items(
        "**Done without being asked**",
        "",
        "I finished early, so I took open tickets.",
        "Each has its own branch.",
        "",
        "| Commit | Branch | Change |",
        "|---|:---:|---|",
        "| `e5f78d2` | `fix/coupon-floor` | Coupons never go below 0 |",
        "| `0c0351a` | `feat/report-csv` | `--csv` flag |",
        "",
        "I also added a README line (`16e2902`)."
      )
    ).toEqual([
      {
        text: "`e5f78d2` · `fix/coupon-floor` · Coupons never go below 0",
        commits: ["e5f78d2"],
      },
      { text: "`0c0351a` · `feat/report-csv` · `--csv` flag", commits: ["0c0351a"] },
    ]);
    expect(
      commits("Done without being asked:", "| Commit |", "| --- |", "| `e5f78d2` |")
    ).toEqual([["e5f78d2"]]);
  });

  test("a list after an introduction, with or without a gap", () => {
    const list = ["- `e5f78d2`: coupons", "- the README"];

    expect(
      texts("### Done without being asked", "", "One branch each:", "", ...list)
    ).toEqual(["`e5f78d2`: coupons", "the README"]);
    expect(
      texts("### Done without being asked", "", "One branch each:", ...list)
    ).toEqual(["`e5f78d2`: coupons", "the README"]);
    expect(texts("**Done without being asked**", "One branch each.", ...list)).toEqual([
      "`e5f78d2`: coupons",
      "the README",
    ]);
  });

  test("a paragraph after a gap, when it names its commit", () => {
    expect(
      items(
        "### Done without being asked",
        "",
        "I fixed `tax()` too,",
        "in `7eb39b4`.",
        "",
        "- `1c0ffee`: the fix you asked for"
      )
    ).toEqual([{ text: "I fixed `tax()` too, in `7eb39b4`.", commits: ["7eb39b4"] }]);
    expect(
      texts("**Done without being asked:**", "", "**Tax:** same bug, see #12, `7eb39b4`.")
    ).toEqual(["**Tax:** same bug, see #12, `7eb39b4`."]);
    expect(
      texts("**Done without being asked**, one thing", "", "The fix is `1c0ffee`.")
    ).toEqual(["one thing"]);
  });

  test("a table row that looks like a rule, and a pipe that is no table", () => {
    const heading = "Done without being asked:";

    expect(
      commits(heading, "| `e5f78d2` | x |", "| - | - |", "| --csv | `0c0351a` |")
    ).toEqual([["e5f78d2"], [], ["0c0351a"]]);
    expect(texts(heading, "- `e5f78d2`: joins with `a | b`")).toEqual([
      "`e5f78d2`: joins with `a | b`",
    ]);
  });

  test("an indented table under a heading that is a bullet", () => {
    expect(
      texts(
        "- **Done without being asked:**",
        "  | Commit | Change |",
        "  |---|---|",
        "  | `e5f78d2` | coupons |",
        "- **Not covered:** rounding"
      )
    ).toEqual(["`e5f78d2` · coupons"]);
  });
});

describe("what is not a section", () => {
  test("the next section, when nothing stands under the heading", () => {
    const next = ["", "- `1c0ffee`: slow on large files"];

    expect(items("**Done without being asked**", "", "**Limits**", ...next)).toEqual([]);
    expect(items("**Done without being asked**", "", "**Limits:**", ...next)).toEqual([]);
    expect(items("## Done without being asked", "", "## Limits", ...next)).toEqual([]);
    expect(items("**Done without being asked**", "", "Nothing.", ...next)).toEqual([]);
    expect(items("**Done without being asked**", "", "## See `1c0ffee`")).toEqual([]);
  });

  test("a list that names no commit, after a sentence of its own", () => {
    expect(
      texts("**Done without being asked**", "I tidied the README.", "", "- Merge it?")
    ).toEqual(["I tidied the README."]);
  });

  test("the rule quoted, told about, in a table or in code", () => {
    expect(
      items(
        '> list it in your reply under "Done without being asked". This is the go-ahead',
        "> **Done without being asked:** quoted `abc1234`",
        "I list extra work in each reply under Done without being asked: like this.",
        '"Done without being asked" is the heading.',
        "Done without being asked is the heading the rule names.",
        "| Done without being asked | yes |",
        "```",
        "**Done without being asked**",
        "- `abc1234`: an example",
        "```"
      )
    ).toEqual([]);
  });

  test("a section that says there was nothing", () => {
    expect(items("**Done without being asked:** nothing.")).toEqual([]);
    expect(items("**Done without being asked**", "- None")).toEqual([]);
    expect(items("**Done without being asked**")).toEqual([]);
    expect(
      texts("**Done without being asked**", "- a test, which changes nothing else")
    ).toHaveLength(1);
  });
});

test("a file, a plain word and a short number are not commits", () => {
  expect(
    commits(
      `${UNASKED_HEADING}:`,
      "- `cart.ts:11`, `defaced.md`, a defaced page, `12345`"
    )
  ).toEqual([[]]);
  expect(commits(`${UNASKED_HEADING}:`, "- undone by git revert 8d93ff7.")).toEqual([
    ["8d93ff7"],
  ]);
});
