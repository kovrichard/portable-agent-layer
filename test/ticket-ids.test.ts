import { describe, expect, test } from "bun:test";
import { findTicketId, shortTicketIds } from "../src/progress/ticket-ids";

describe("findTicketId", () => {
  const ids = ["k7m2", "w90h", "w90hx3qa", "r2d4k9pa", "r2d4mm7c", "151"];

  test("an exact id wins over a longer id it is the start of", () => {
    expect(findTicketId(ids, "w90h")).toEqual({ id: "w90h" });
  });

  test("a unique start of at least four characters names the ticket", () => {
    expect(findTicketId(ids, "w90hx")).toEqual({ id: "w90hx3qa" });
    expect(findTicketId(ids, "r2d4k")).toEqual({ id: "r2d4k9pa" });
  });

  test("a start shared by two tickets names both and picks neither", () => {
    expect(findTicketId(ids, "r2d4")).toEqual({ ambiguous: ["r2d4k9pa", "r2d4mm7c"] });
  });

  test("fewer than four characters is never taken as a start", () => {
    expect(findTicketId(ids, "k7m")).toEqual({ missing: true });
  });

  test("an id nobody has is missing", () => {
    expect(findTicketId(ids, "zzzz")).toEqual({ missing: true });
  });
});

describe("shortTicketIds", () => {
  test("shows four characters while they are unique", () => {
    expect(shortTicketIds(["k7m2p3xa", "w90hx3qa"])).toEqual(
      new Map([
        ["k7m2p3xa", "k7m2"],
        ["w90hx3qa", "w90h"],
      ])
    );
  });

  test("shows as many as it takes when two ids start alike", () => {
    const shown = shortTicketIds(["r2d4k9pa", "r2d4mm7c"]);

    expect(shown.get("r2d4k9pa")).toBe("r2d4k");
    expect(shown.get("r2d4mm7c")).toBe("r2d4m");
  });

  test("an old id that a new one starts with keeps its whole id, and the new one shows more", () => {
    const shown = shortTicketIds(["w90h", "w90hx3qa"]);

    expect(shown.get("w90h")).toBe("w90h");
    expect(shown.get("w90hx3qa")).toBe("w90hx");
  });

  test("old numbers and short ids are shown whole", () => {
    expect(shortTicketIds(["151", "k7m2"])).toEqual(
      new Map([
        ["151", "151"],
        ["k7m2", "k7m2"],
      ])
    );
  });

  test("every shown id finds its own ticket again", () => {
    const ids = ["w90h", "w90hx3qa", "r2d4k9pa", "r2d4mm7c", "151", "k7m2p3xa"];

    for (const [id, shown] of shortTicketIds(ids))
      expect(findTicketId(ids, shown)).toEqual({ id });
  });
});
