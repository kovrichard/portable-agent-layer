import { describe, expect, test } from "bun:test";
import { PassThrough } from "node:stream";
import { askLineOn } from "../src/cli/ask-line";

describe("askLineOn", () => {
  test("two answers pasted at once answer two questions in order", async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    const first = askLineOn(input, output, "first? ");
    input.write("y\n/new/place\n");

    expect(await first).toBe("y");
    expect(await askLineOn(input, output, "second? ")).toBe("/new/place");
  });

  test("answers typed one after the other each answer their own question", async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    const first = askLineOn(input, output, "first? ");
    input.write("y\n");

    expect(await first).toBe("y");
    const second = askLineOn(input, output, "second? ");
    input.write("/new/place\n");

    expect(await second).toBe("/new/place");
  });
});
