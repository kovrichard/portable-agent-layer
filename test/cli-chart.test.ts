import { describe, expect, test } from "bun:test";
import { columns, sparkline } from "../src/cli/ui/chart";
import { createStyle, PALETTE } from "../src/cli/ui/style";

const style = createStyle({ rich: true, color: "truecolor", unicode: true, width: 80 });

describe("the charts' gradient", () => {
  test("a sparkline leaves empty values blank and ends in the brand colour", () => {
    const line = sparkline(style, [0, 4, 8]);

    expect(line[0]).toBe(" ");
    expect(line.endsWith(style.paint(PALETTE.brand, "█"))).toBe(true);
  });

  test("the last column is drawn in the brand colour", () => {
    const [row] = columns(style, [1, 1, 1], 1);

    expect(row.endsWith(style.paint(PALETTE.brand, "███"))).toBe(true);
  });
});
