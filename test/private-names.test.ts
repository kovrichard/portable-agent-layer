import { describe, expect, test } from "bun:test";
import { nameTerms, privacyHits } from "../src/safety/private-names";

const terms = nameTerms(["Nóra Szabó-Kertész", "Al", "nora.sz@example.com"]);

describe("nameTerms", () => {
  test("keeps each name part of four letters or more, accents and case folded, and emails whole", () => {
    expect([...terms].sort()).toEqual([
      "kertesz",
      "nora",
      "nora.sz@example.com",
      "szabo",
    ]);
  });
});

describe("privacyHits", () => {
  test("finds a name in prose, in an identifier's parts, and an email, with its line", () => {
    const text = [
      "const ok = 1;",
      "// asked by Nora",
      "function noraWrote() {}",
      "const SZABO_ID = 2;",
      "mail NORA.SZ@example.com",
    ].join("\n");

    expect(privacyHits(text, terms, [])).toEqual([
      { line: 2, term: "nora" },
      { line: 3, term: "nora" },
      { line: 4, term: "szabo" },
      { line: 5, term: "nora" },
      { line: 5, term: "nora.sz@example.com" },
    ]);
  });

  test("a name inside a longer word is no hit", () => {
    expect(privacyHits("const TEAMNORA = honorable;", terms, [])).toEqual([]);
  });

  test("an allowed context hides the hits inside it, not the rest of the line", () => {
    const allowed = ["github.com/nora/app"];

    expect(privacyHits("see github.com/nora/app and Nora", terms, allowed)).toEqual([
      { line: 1, term: "nora" },
    ]);
    expect(privacyHits("see github.com/nora/app", terms, allowed)).toEqual([]);
  });
});
