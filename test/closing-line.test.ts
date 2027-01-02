import { beforeEach, describe, expect, test } from "bun:test";
import { buildClaudeMd } from "../src/context/claude-md";
import { CLOSING_MARK, closingLineOf } from "../src/core/closing-line";
import { reload } from "../src/core/settings";
import { freshTestDir } from "./lib/test-home";

beforeEach(() => {
  process.env.PAL_HOME = freshTestDir(import.meta.file);
  reload();
});

const said = (reply: string) => closingLineOf(reply, "Ada");

describe("the line a reply closes with", () => {
  test("is read without its mark and the assistant's name", () => {
    expect(said(`Work.\n\n${CLOSING_MARK} Ada: The upload test passes.`)).toBe(
      "The upload test passes."
    );
  });

  test.each([
    ["without the emoji's variation selector", "🗣 Ada: Done."],
    ["in bold", `**${CLOSING_MARK} Ada: Done.**`],
    ["with the name in bold", `${CLOSING_MARK} **Ada:** Done.`],
    ["with the name in capitals", `${CLOSING_MARK} ADA: Done.`],
    ["without a name", `${CLOSING_MARK} Done.`],
    ["on a line below the mark", `${CLOSING_MARK} Ada:\n\nDone.`],
  ])("is read %s", (_, reply) => {
    expect(said(reply)).toBe("Done.");
  });

  test("is read without bold inside it", () => {
    expect(said(`${CLOSING_MARK} Ada: Good idea, but **not enough. See why.**`)).toBe(
      "Good idea, but not enough. See why."
    );
  });

  test("keeps a colon that is not the name's", () => {
    expect(said(`${CLOSING_MARK} Left: the docs.`)).toBe("Left: the docs.");
  });

  test("is the last one, when a reply has more", () => {
    expect(said(`${CLOSING_MARK} Ada: First.\nmore\n${CLOSING_MARK} Ada: Second.`)).toBe(
      "Second."
    );
  });

  test("is none when the mark stands inside a sentence or says nothing", () => {
    expect(said(`The line with ${CLOSING_MARK} stays.`)).toBeNull();
    expect(said(`${CLOSING_MARK} Ada:`)).toBeNull();
    expect(said("")).toBeNull();
  });

  test("is asked for by the instructions PAL writes, with the same mark", () => {
    const written = buildClaudeMd();

    expect(written).toContain(`\n${CLOSING_MARK} `);
    expect(written).not.toContain("{{");
  });
});
