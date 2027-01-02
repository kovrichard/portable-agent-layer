import { PALETTE, type Style, visibleWidth } from "./style";

const WORDMARK = [
  "████████▄     ▐███▌     ███",
  "███▀▀▀▀██▙   ▗█████▖    ███",
  "███▄▄▄▄██▛  ▗███ ███▖   ███",
  "████████▀   ▟██▙▄▟██▙   ███",
  "███        ▟█████████▙  ███▄▄▖ ▗▄",
  "███       ▗██▛     ▜██▖ █████▌▗██",
];

const TAGLINE = "Your context, in every agent.";
const INDENT = "  ";
const GAP = "   ";
const WORDMARK_WIDTH = Math.max(...WORDMARK.map(visibleWidth));
const FULL_BANNER_WIDTH =
  INDENT.length + WORDMARK_WIDTH + GAP.length + visibleWidth(TAGLINE);

function wordmarkRow(style: Style, row: string): string {
  const padding = " ".repeat(WORDMARK_WIDTH - visibleWidth(row));

  return `${style.bold(row)}${padding}`;
}

export function compactBanner(style: Style, version: string): string {
  const name = `${style.glyph.dot} Portable Agent Layer`;

  return `${style.bold("PAL")} ${style.soft(version)} ${style.dim(name)}`;
}

export function banner(style: Style, version: string): string[] {
  const { term } = style;
  if (!term.unicode || term.width < FULL_BANNER_WIDTH)
    return ["", compactBanner(style, version), ""];
  const side = [
    "",
    style.bold(style.paint(PALETTE.brand, "Portable Agent Layer")),
    style.soft(`v${version}`),
    style.italic(style.soft(TAGLINE)),
    "",
    "",
  ];

  return [
    "",
    ...WORDMARK.map((row, i) =>
      `${INDENT}${wordmarkRow(style, row)}${GAP}${side[i]}`.trimEnd()
    ),
    "",
  ];
}
