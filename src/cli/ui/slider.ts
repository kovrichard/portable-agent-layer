/**
 * One choice from a few ordered stops, moved with the arrow keys: for a setting
 * that is a matter of degree, where a list would hide that the stops build on each other.
 */

import { emitKeypressEvents } from "node:readline";
import { mark, railGap, railNote, railNotes } from "./rail";
import { PALETTE, type Style, visibleWidth } from "./style";

interface Stop {
  label: string;
  /** What choosing it means, one paragraph each. */
  says: string[];
}

export interface Slider {
  question: string;
  stops: Stop[];
}

interface Key {
  name?: string;
  sequence?: string;
  ctrl?: boolean;
}

/** What the slider reads from: the terminal, or a stream in a test. */
export interface KeyInput extends NodeJS.ReadableStream {
  setRawMode?: (raw: boolean) => unknown;
}

const LABEL_GAP = 4;
const RAIL_INDENT = 3;
const HOW_TO = "←/→ move · Enter choose · Esc skip";
const HOW_TO_ASCII = "left/right move - Enter choose - Esc skip";

function centred(text: string, width: number, fill = " "): string {
  const room = Math.max(0, width - visibleWidth(text));
  const left = Math.floor(room / 2);

  return `${fill.repeat(left)}${text}${fill.repeat(room - left)}`;
}

/** The dot of one stop with its half of the line to each neighbour. */
function trackCell(style: Style, width: number, index: number, at: number, last: number) {
  const { glyph } = style;
  const side = Math.floor((width - 1) / 2);
  const line = (length: number, reached: boolean, drawn: boolean) => {
    if (!drawn) return " ".repeat(length);
    const text = glyph.box.h.repeat(length);

    return reached ? style.paint(PALETTE.violet, text) : style.dim(text);
  };
  const dot =
    index === at ? style.paint(PALETTE.cyan, glyph.healthy) : style.dim(glyph.todo);

  return [
    line(side, index <= at, index > 0),
    dot,
    line(width - 1 - side, index < at, index < last),
  ].join("");
}

function wideTrack(style: Style, { stops }: Slider, at: number, width: number): string[] {
  const last = stops.length - 1;
  const label = (text: string, index: number) => {
    const cell = centred(text, width);

    return index === at ? style.bold(cell) : style.soft(cell);
  };

  return [
    stops.map((stop, index) => label(stop.label, index)).join(""),
    stops.map((_, index) => trackCell(style, width, index, at, last)).join(""),
  ];
}

/** The stop alone, for a terminal too narrow to show them side by side. */
function narrowTrack(style: Style, { stops }: Slider, at: number): string[] {
  const position = style.dim(`${at + 1}/${stops.length}`);

  return [`< ${style.bold(stops[at].label)} >  ${position}`];
}

function track(style: Style, slider: Slider, at: number): string[] {
  const width =
    Math.max(...slider.stops.map(({ label }) => visibleWidth(label))) + LABEL_GAP;
  const fits = width * slider.stops.length + RAIL_INDENT < style.term.width;

  return fits ? wideTrack(style, slider, at, width) : narrowTrack(style, slider, at);
}

const explanation = (style: Style, { says }: Stop): string[] =>
  says.flatMap((paragraph) => railNotes(style, paragraph, style.soft));

/** Every stop takes the height of the tallest, so the lines below never jump. */
function explanationOf(style: Style, { stops }: Slider, at: number): string[] {
  const height = Math.max(...stops.map((stop) => explanation(style, stop).length));
  const lines = explanation(style, stops[at]);

  return [...lines, ...new Array(height - lines.length).fill(railGap(style))];
}

export function sliderLines(style: Style, slider: Slider, at: number): string[] {
  const howTo = style.term.unicode ? HOW_TO : HOW_TO_ASCII;

  return [
    `${mark(style, "ask")}  ${slider.question}`,
    railGap(style),
    ...track(style, slider, at).map((line) => railNote(style, line)),
    railGap(style),
    ...explanationOf(style, slider, at),
    railGap(style),
    ...railNotes(style, howTo, style.dim),
  ];
}

type Move = { at: number } | "choose" | "skip";

/** What one key does: move, jump to a stop by its number, choose, or skip. */
export function pressed(key: Key, at: number, count: number): Move {
  if (key.name === "return" || key.name === "enter") return "choose";

  if (key.name === "escape" || (key.ctrl && key.name === "c")) return "skip";

  if (key.name === "left" || key.name === "h") return { at: Math.max(0, at - 1) };

  if (key.name === "right" || key.name === "l")
    return { at: Math.min(count - 1, at + 1) };
  const number = Number(key.sequence);

  return number >= 1 && number <= count ? { at: number - 1 } : { at };
}

const clearAbove = (lines: number) => `\x1b[${lines}A\r\x1b[0J`;

function settledLines(style: Style, { question, stops }: Slider, at: number): string[] {
  return [
    `${mark(style, "info")}  ${question}`,
    railNote(style, style.soft(stops[at].label)),
  ];
}

/** The chosen stop's index, or null when the person skipped the question. */
export function askSlider(
  style: Style,
  slider: Slider,
  start: number,
  input: KeyInput = process.stdin,
  write: (text: string) => void = (text) => {
    process.stdout.write(text);
  }
): Promise<number | null> {
  let at = start;
  let shown = 0;
  const show = (lines: string[]) => {
    write(`${shown > 0 ? clearAbove(shown) : ""}${lines.join("\n")}\n`);
    shown = lines.length;
  };
  emitKeypressEvents(input);
  input.setRawMode?.(true);
  input.resume();
  show(sliderLines(style, slider, at));

  return new Promise((done) => {
    const finish = (chosen: number | null) => {
      input.off("keypress", onKey);
      input.setRawMode?.(false);
      input.pause();

      if (chosen === null) write(clearAbove(shown));
      else show(settledLines(style, slider, chosen));
      done(chosen);
    };
    const onKey = (_: string | undefined, key: Key) => {
      const move = pressed(key, at, slider.stops.length);
      if (move === "choose") return finish(at);

      if (move === "skip") return finish(null);
      at = move.at;
      show(sliderLines(style, slider, at));
    };
    input.on("keypress", onKey);
  });
}
