import { describe, expect, test } from "bun:test";
import { withoutStalePalHomes } from "../src/targets/opencode/stale-pal-homes";

const PAL_FILES = ["memory/relationship/opinions-context.md", "docs/STEERING_RULES.md"];
const REAL = "/home/u/.pal";
const GONE = "/tmp/sandbox/.pal";

const config = {
  instructions: [
    `${REAL}/memory/relationship/opinions-context.md`,
    `${REAL}/docs/STEERING_RULES.md`,
    "/home/u/notes/my-own-rules.md",
    `${GONE}/memory/relationship/opinions-context.md`,
    `${GONE}/docs/STEERING_RULES.md`,
  ],
  permission: {
    external_directory: {
      [`${REAL}/**`]: "allow",
      [`${GONE}/**`]: "allow",
      "/srv/**": "ask",
    },
  },
};

const onlyGoneIsMissing = (path: string) => !path.startsWith(GONE);

describe("withoutStalePalHomes", () => {
  test("drops a deleted PAL home's instructions and its allow rule, keeping everything else", () => {
    expect(withoutStalePalHomes(config, PAL_FILES, REAL, onlyGoneIsMissing)).toEqual({
      instructions: [
        `${REAL}/memory/relationship/opinions-context.md`,
        `${REAL}/docs/STEERING_RULES.md`,
        "/home/u/notes/my-own-rules.md",
      ],
      permission: { external_directory: { [`${REAL}/**`]: "allow", "/srv/**": "ask" } },
    });
  });

  test("a missing file of the user's own is never touched", () => {
    const own = { instructions: ["/home/u/notes/gone.md"] };

    expect(withoutStalePalHomes(own, PAL_FILES, REAL, () => false)).toEqual(own);
  });

  test("the PAL home being installed is kept even before its files exist", () => {
    const fresh = { instructions: [`${REAL}/docs/STEERING_RULES.md`] };

    expect(withoutStalePalHomes(fresh, PAL_FILES, REAL, () => false)).toEqual(fresh);
  });
});
