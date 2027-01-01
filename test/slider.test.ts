import { describe, expect, test } from "bun:test";
import { PassThrough } from "node:stream";
import { askSlider, pressed, type Slider, sliderLines } from "../src/cli/ui/slider";
import { createStyle, type Style, visibleWidth } from "../src/cli/ui/style";
import type { Terminal } from "../src/cli/ui/terminal";

const styleOf = (term: Partial<Terminal> = {}): Style =>
  createStyle({ rich: true, color: "none", unicode: true, width: 80, ...term });

const SLIDER: Slider = {
  question: "How spicy?",
  stops: [
    { label: "Mild", says: ["No heat at all."] },
    { label: "Medium", says: ["Some heat.", "Ask for water."] },
    { label: "Hot", says: ["All of it."] },
  ],
};

const plain = (style: Style, at: number) =>
  sliderLines(style, SLIDER, at).map((line) => Bun.stripANSI(line).trimEnd());

describe("the picture", () => {
  test("puts the dot under the stop it stands on and says what that stop means", () => {
    expect(plain(styleOf(), 1)).toEqual([
      "◆  How spicy?",
      "│",
      "│     Mild     Medium     Hot",
      "│      ○─────────●─────────○",
      "│",
      "│  Some heat.",
      "│  Ask for water.",
      "│",
      "│  ←/→ move · Enter choose · Esc skip",
    ]);
  });

  test("keeps its height while moving, so nothing below it jumps", () => {
    const heights = [0, 1, 2].map((at) => plain(styleOf(), at).length);

    expect(new Set(heights).size).toBe(1);
  });

  test("shows one stop at a time where they do not fit side by side", () => {
    const lines = plain(styleOf({ width: 26 }), 2);

    expect(lines).toContain("│  < Hot >  3/3");
    expect(Math.max(...lines.map(visibleWidth))).toBeLessThanOrEqual(26);
  });

  test("needs no Unicode", () => {
    const text = plain(styleOf({ unicode: false }), 0).join("\n");

    expect(text).toContain("*---------o---------o");
    expect(text).toMatch(/^[\x20-\x7e\n]*$/);
  });

  test("colours the way up to the chosen stop, and the stop itself", () => {
    const style = styleOf({ color: "truecolor" });
    const track = (at: number) => sliderLines(style, SLIDER, at)[3];

    expect(track(0)).not.toBe(track(2));
    expect(track(2)).toContain(style.paint([34, 211, 238], "●"));
    expect(track(2)).toContain(style.paint([167, 139, 250], "─────"));
    expect(track(0)).not.toContain(style.paint([167, 139, 250], "─────"));
  });
});

describe("a key", () => {
  test.each([
    ["right", { name: "right" }, { at: 2 }],
    ["l", { name: "l" }, { at: 2 }],
    ["left", { name: "left" }, { at: 0 }],
    ["h", { name: "h" }, { at: 0 }],
    ["the number of a stop", { sequence: "3" }, { at: 2 }],
    ["a number no stop has", { sequence: "4" }, { at: 1 }],
    ["zero", { sequence: "0" }, { at: 1 }],
    ["any other letter", { name: "x", sequence: "x" }, { at: 1 }],
    ["Enter", { name: "return" }, "choose"],
    ["Enter on a number pad", { name: "enter" }, "choose"],
    ["Escape", { name: "escape" }, "skip"],
    ["Ctrl-C", { name: "c", ctrl: true }, "skip"],
    ["a plain c", { name: "c", sequence: "c" }, { at: 1 }],
  ] as const)("%s", (_, key, move) => {
    expect(pressed(key, 1, 3)).toEqual(move);
  });

  test("stops at both ends", () => {
    expect(pressed({ name: "left" }, 0, 3)).toEqual({ at: 0 });
    expect(pressed({ name: "right" }, 2, 3)).toEqual({ at: 2 });
  });
});

describe("asking", () => {
  const RIGHT = "\x1b[C";

  function asked(start: number, typed: string) {
    const raw: boolean[] = [];
    const input = Object.assign(new PassThrough(), {
      setRawMode: (on: boolean) => raw.push(on),
    });
    let out = "";
    const answer = askSlider(styleOf(), SLIDER, start, input, (text) => {
      out += text;
    });
    input.write(typed);

    return { answer, raw, input, output: () => out };
  }

  test("answers with the stop the person moved to", async () => {
    const { answer, output } = asked(0, `${RIGHT}${RIGHT}\r`);

    expect(await answer).toBe(2);
    expect(output()).toEndWith("◇  How spicy?\n│  Hot\n");
  });

  test("answers with the start when only Enter is pressed", async () => {
    expect(await asked(1, "\r").answer).toBe(1);
  });

  test("answers nothing when skipped, and takes its picture away", async () => {
    const { answer, output } = asked(1, "\x03");

    expect(await answer).toBeNull();
    expect(output()).toEndWith("\x1b[9A\r\x1b[0J");
  });

  test("gives the terminal back as it was", async () => {
    const { answer, raw, input } = asked(0, "\r");
    await answer;

    expect(raw).toEqual([true, false]);
    expect(input.listenerCount("keypress")).toBe(0);
    expect(input.isPaused()).toBe(true);
  });
});
