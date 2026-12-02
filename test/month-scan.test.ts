import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { BronzeMonth, LoggedEvent } from "../src/bronze/events";
import { scanMonth, typeOfLine } from "../src/bronze/month-tail";
import { freshTestDir } from "./lib/test-home";

let month: BronzeMonth;

beforeEach(() => {
  month = {
    month: "2026-11",
    file: resolve(freshTestDir(import.meta.file), "2026-11.jsonl"),
  };
  writeFileSync(month.file, "");
});

const line = (id: string, type: string, extra = "") =>
  `{"v":1,"id":"${id}","ts":"2026-11-02T10:00:00.000Z","type":"${type}"${extra}}\n`;

const typeOf = (text: string) => typeOfLine(Buffer.from(text), 0, text.length);

function scanned(from = 0, wanted = ["turn"]) {
  const seen: { id: string; at: number }[] = [];
  const end = scanMonth(
    month,
    from,
    (type) => wanted.includes(type),
    (event: LoggedEvent, at: number) => seen.push({ id: event.id, at })
  );

  return { seen, end };
}

describe("reading an event's type off its bytes", () => {
  test("reads the type of a line written the way PAL writes events", () => {
    expect(typeOf(line("a", "hook_run").trim())).toBe("hook_run");
  });

  test("reads nothing when the type comes after a nested object", () => {
    expect(typeOf('{"v":1,"meta":{"x":1},"type":"turn"}')).toBeNull();
  });

  test("reads the type only within the line's first 200 bytes", () => {
    const keyAt = (at: number) => `{"v":1,"id":"${"x".repeat(at - 14)}","type":"turn"}`;

    expect(keyAt(199).indexOf(',"type"')).toBe(199);
    expect(typeOf(keyAt(199))).toBe("turn");
    expect(typeOf(keyAt(200))).toBeNull();
  });

  test("reads nothing from a type value that does not close on its own line", () => {
    expect(typeOf('{"v":1,"type":"tu')).toBeNull();
    const torn = '{"v":1,"type":"tu\n{"v":1,"type":"turn"}';
    expect(typeOfLine(Buffer.from(torn), 0, torn.indexOf("\n"))).toBeNull();
  });

  test("reads nothing from a type with an escape in it, or none at all", () => {
    expect(typeOf('{"v":1,"type":"tu\\"rn"}')).toBeNull();
    expect(typeOf('{"v":1,"id":"a"}')).toBeNull();
  });

  test("reads nothing past the end of its own line", () => {
    const text = `{"v":1,"id":"a"}\n${line("b", "turn")}`;
    expect(typeOfLine(Buffer.from(text), 0, text.indexOf("\n"))).toBeNull();
  });
});

describe("scanning a bronze month", () => {
  test("hands on each wanted event with the byte its line starts at", () => {
    appendFileSync(
      month.file,
      line("a", "turn") + line("b", "hook_run") + line("c", "turn")
    );
    const text = readFileSync(month.file, "utf-8");

    const { seen, end } = scanned();

    expect(seen).toEqual([
      { id: "a", at: 0 },
      { id: "c", at: text.indexOf('{"v":1,"id":"c"') },
    ]);
    expect(end).toBe(text.length);
  });

  test("parses no line whose type it reads off the bytes as unwanted", () => {
    appendFileSync(month.file, line("a", "turn") + line("b", "hook_run").repeat(5));
    const parse = spyOn(JSON, "parse");

    scanned();

    expect(parse).toHaveBeenCalledTimes(1);
    parse.mockRestore();
  });

  test("parses a line it cannot read the type off, and keeps it only if wanted", () => {
    appendFileSync(
      month.file,
      '{"v":1,"meta":{"x":1},"id":"nested","type":"turn"}\n' +
        '{"v":1,"meta":{"x":1},"id":"other","type":"reply"}\n'
    );

    expect(scanned().seen.map((s) => s.id)).toEqual(["nested"]);
  });

  test("skips a line that is not an event and reads on", () => {
    appendFileSync(month.file, `rity":"user","type":"turn"}\n${line("a", "turn")}`);

    expect(scanned().seen.map((s) => s.id)).toEqual(["a"]);
  });

  test("leaves a line still being written for the next scan", () => {
    const whole = line("a", "turn");
    appendFileSync(month.file, `${whole}{"v":1,"id":"b","ts":"2026-11`);

    const first = scanned();
    expect(first).toEqual({ seen: [{ id: "a", at: 0 }], end: whole.length });

    appendFileSync(month.file, '-02T10:00:00.000Z","type":"turn"}\n');
    expect(scanned(first.end).seen).toEqual([{ id: "b", at: whole.length }]);
  });

  test("reads from the byte asked for, not before", () => {
    const first = line("a", "turn");
    appendFileSync(month.file, first + line("b", "turn"));

    expect(scanned(first.length).seen.map((s) => s.id)).toEqual(["b"]);
  });

  test("reads lines across its chunks whole, however long", () => {
    const long = line("long", "turn", `,"pad":"${"x".repeat(9 * 1024 * 1024)}"`);
    appendFileSync(month.file, line("a", "turn") + long + line("b", "turn"));

    const { seen, end } = scanned();

    expect(seen.map((s) => s.id)).toEqual(["a", "long", "b"]);
    expect(seen[2]?.at).toBe(line("a", "turn").length + long.length);
    expect(end).toBe(readFileSync(month.file).length);
  });
});
