import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { closingLineOf } from "../src/core/closing-line";
import { assets } from "../src/core/paths";

describe("closingLineOf", () => {
  test.each([
    ["the whole reply", "🗣️ Jarvis: You're welcome."],
    ["the end of a longer one", "# Result\n\n- a\n- b\n\n🗣️ Jarvis: You're welcome."],
    ["followed by blank lines", "Done.\n🗣️ Jarvis: You're welcome.\n\n  \n"],
    ["written in bold", "Done.\n\n**🗣️ Jarvis: You're welcome.**"],
    ["with the plain form of the symbol", "Done.\n\n\u{1F5E3} Jarvis: You're welcome."],
  ])("finds the line when it is %s", (_, reply) => {
    expect(closingLineOf(reply)).toBe("Jarvis: You're welcome.");
  });

  test.each([
    ["there is none", "Done. All tests pass."],
    ["more text comes after it", "🗣️ Jarvis: Done.\n\nOne more thing: push it?"],
    ["the symbol stands inside the last line", "The marker is 🗣️ in every reply."],
    ["the reply is empty", ""],
  ])("finds nothing when %s", (_, reply) => {
    expect(closingLineOf(reply)).toBeNull();
  });

  test("the instructions ask for the line this reads", () => {
    const template = readFileSync(assets.agentsMdTemplate(), "utf-8");
    const asked = template.split("\n").filter((line) => closingLineOf(line) !== null);

    expect(asked).toHaveLength(1);
    expect(asked[0]).toStartWith("🗣️ {{IDENTITY_NAME}}: ");
  });
});
