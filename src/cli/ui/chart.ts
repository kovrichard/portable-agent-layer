import { mix, PALETTE, type Style } from "./style";

const EIGHTHS = ["", "▏", "▎", "▍", "▌", "▋", "▊", "▉"];
const LEVELS = ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"];
const ASCII_LEVELS = [".", ":", "-", "=", "+", "*", "#", "@"];

const RAMP_START = mix(PALETTE.brand, PALETTE.shade, 0.45);

function rampColor(t: number) {
  return mix(RAMP_START, PALETTE.brand, t);
}

function gradientAt(style: Style, text: string, from: number, span: number): string {
  return [...text]
    .map((ch, i) => (ch === " " ? ch : style.paint(rampColor((from + i) / span), ch)))
    .join("");
}

/** A bar of `width` cells at full scale, drawn to eighths of a cell. */
export function hbar(style: Style, value: number, max: number, width: number): string {
  const eighths = max > 0 ? Math.round((value / max) * width * 8) : 0;
  const full = Math.floor(eighths / 8);
  const glyphs = style.term.unicode
    ? `${"█".repeat(full)}${EIGHTHS[eighths % 8]}`
    : "#".repeat(Math.round(eighths / 8));
  const sliver = style.term.unicode ? "▏" : "#";
  const bar = value > 0 && glyphs === "" ? sliver : glyphs;

  return `${gradientAt(style, bar, 0, Math.max(1, width - 1))}${" ".repeat(Math.max(0, width - [...bar].length))}`;
}

function cell(
  style: Style,
  value: number,
  max: number,
  row: number,
  height: number
): string {
  const eighths = max > 0 ? Math.round((value / max) * height * 8) : 0;
  const filled = eighths - row * 8;
  if (filled <= 0) return " ";

  if (!style.term.unicode) return "#";

  return filled >= 8 ? "█" : LEVELS[filled - 1];
}

/** Rows from the top down; each column is `colWidth` cells wide with a one-cell gap. */
export function columns(
  style: Style,
  values: number[],
  height: number,
  colWidth = 3
): string[] {
  const max = Math.max(0, ...values);
  const span = Math.max(1, values.length - 1);

  return Array.from({ length: height }, (_, i) => {
    const row = height - 1 - i;

    return values
      .map((value, col) => {
        const glyph = cell(style, value, max, row, height);
        const color = rampColor(col / span);

        return glyph === " "
          ? " ".repeat(colWidth)
          : style.paint(color, glyph.repeat(colWidth));
      })
      .join(" ");
  });
}

/** One cell per value, `repeat` cells wide. */
export function sparkline(style: Style, values: number[], repeat = 1): string {
  const max = Math.max(0, ...values);
  const levels = style.term.unicode ? LEVELS : ASCII_LEVELS;
  const glyphs = values.map((value) => {
    if (value === 0 || max === 0) return " ".repeat(repeat);
    const level = Math.min(levels.length - 1, Math.floor((value / max) * levels.length));

    return levels[level].repeat(repeat);
  });

  return gradientAt(style, glyphs.join(""), 0, Math.max(1, values.length * repeat - 1));
}
