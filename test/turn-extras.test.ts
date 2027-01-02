import { describe, expect, test } from "bun:test";
import { CLOSING_MARK } from "../src/core/closing-line";
import {
  endsWithClosingLine,
  imageCount,
  languageOf,
  pastedChars,
  slashCommandOf,
} from "../src/opinions/turn-extras";

describe("languageOf", () => {
  test("names English and Hungarian by their common words", () => {
    expect(languageOf("what is the state of the build")).toBe("en");
    expect(languageOf("szerintem ez nem jó, de meg kell nézni hogy van-e más")).toBe(
      "hu"
    );
  });

  test("stays silent when too few common words say which", () => {
    expect(languageOf("push it")).toBeNull();
    expect(languageOf("")).toBeNull();
  });
});

describe("pastedChars", () => {
  test("counts the characters inside every pasted block", () => {
    const prompt =
      'look <pasted_content id="a">12345</pasted_content id="a"> and <pasted_content id="b">678</pasted_content id="b">';
    expect(pastedChars(prompt)).toBe(8);
  });

  test("is zero without a paste", () => {
    expect(pastedChars("plain prompt")).toBe(0);
  });
});

describe("imageCount", () => {
  test("counts image markers", () => {
    expect(imageCount("compare [Image #1] with [Image #2]")).toBe(2);
    expect(imageCount("no images")).toBe(0);
  });
});

describe("slashCommandOf", () => {
  test("reads a typed slash command or the command tag the agent wraps it in", () => {
    expect(slashCommandOf("/loop 5m check ci")).toBe("loop");
    expect(slashCommandOf("<command-name>/code-review</command-name> args")).toBe(
      "code-review"
    );
  });

  test("a path in the middle of a prompt is not a command", () => {
    expect(slashCommandOf("read /etc/hosts please")).toBeNull();
  });
});

describe("endsWithClosingLine", () => {
  test.each([
    ["it is the whole reply", `${CLOSING_MARK} Ada: Done.`],
    ["it ends a longer reply", `# Result\n\n- a\n\n${CLOSING_MARK} Ada: Done.`],
    ["only blank lines follow", `Work.\n${CLOSING_MARK} Ada: Done.\n\n  \n`],
    [
      "its paragraph is wrapped",
      `${CLOSING_MARK} Ada: Done, but the docs\nare still open.`,
    ],
  ])("is true when %s", (_, reply) => {
    expect(endsWithClosingLine(reply, "Ada")).toBe(true);
  });

  test.each([
    ["there is none", "Done. All tests pass."],
    ["more text comes after it", `${CLOSING_MARK} Ada: Done.\n\nShould I push it?`],
    ["it says nothing", `Work.\n\n${CLOSING_MARK} Ada:`],
  ])("is false when %s", (_, reply) => {
    expect(endsWithClosingLine(reply, "Ada")).toBe(false);
  });
});
