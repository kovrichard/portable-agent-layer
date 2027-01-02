import { describe, expect, test } from "bun:test";
import {
  commandOf,
  programOf,
  segmentsOf,
  unquoted,
  withoutHeredocBodies,
  wordsOf,
} from "../src/incubator/shield/shell-words";

const programIn = (command: string) => programOf(commandOf(wordsOf(command)));

describe("the program a step runs", () => {
  test.each([
    "sudo",
    "env",
    "nice",
    "time",
    "timeout",
    "command",
    "nohup",
    "rtk",
    "if",
    "then",
    "elif",
    "else",
    "while",
    "until",
    "do",
    "!",
    "{",
  ])("stands behind %s", (word) => {
    expect(programIn(`${word} git push`)).toBe("git");
  });

  test.each([
    ["timeout 1.25s git push", "git"],
    ["timeout --signal=KILL 60 git push", "git"],
    ["env A=1 -i git push", "git"],
    ["A=1 B=2 git push", "git"],
    ["timeout 7zip-job git", "7zip-job"],
    ["nice half-5 git", "half-5"],
    ["-x git push", "-x"],
    ["60 git push", "60"],
    ["C:\\Git\\bin\\git.EXE push", "git"],
    ["a.exe.sh x", "a.exe.sh"],
    ["A=1", ""],
    ["", ""],
  ])("%s", (command, program) => {
    expect(programIn(command)).toBe(program);
  });
});

describe("the steps of a command line", () => {
  test.each([
    ["a && b | c; d & (e)\nf", ["a", "b", "c", "d", "e", "f"]],
    ["git commit \\\n  -n", ["git commit    -n"]],
    ["git commit\\\r\n-n", ["git commit -n"]],
    ["echo a\\nb", ["echo a\\nb"]],
    ["a # b; c\nd", ["a", "d"]],
    ["a#b; c", ["a#b", "c"]],
    [`a "b; \\"c; d"; e`, [`a "b; \\"c; d"`, "e"]],
    ["a 'b; c'; d", ["a 'b; c'", "d"]],
    ["", []],
  ])("%j", (command, steps) => {
    expect(segmentsOf(command)).toEqual(steps);
  });
});

test("a word keeps its quotes until they are taken off, wherever they stand", () => {
  const words = wordsOf(`cat "my dir"/.env -m"a b" it\\ s ''`);

  expect(words).toEqual(["cat", `"my dir"/.env`, `-m"a b"`, "it\\ s", "''"]);
  expect(words.map(unquoted)).toEqual(["cat", "my dir/.env", "-ma b", "it\\ s", ""]);
  expect(unquoted(`"say 'no'"`)).toBe("say 'no'");
});

describe("heredocs", () => {
  function parted(command: string) {
    const seen: [string, string][] = [];
    const rest = withoutHeredocBodies(command, (opener, body) =>
      seen.push([opener, body])
    );

    return { rest, seen };
  }

  test.each([
    ["cat <<EOF > a\none\ntwo\nEOF\nls", "cat  > a\nls", [["cat ", "one\ntwo"]]],
    ["cat <<'EOF'\none\nEOF", "cat ", [["cat ", "one"]]],
    ["sh <<-X\n\tone\n\tX\nls", "sh \nls", [["sh ", "\tone"]]],
    ["cat <<E\nE", "cat ", [["cat ", ""]]],
    ["cat <<E\nopen", "cat <<E\nopen", []],
    ["cat <<<E\nE", "cat <<<E\nE", []],
    ["a\nb", "a\nb", []],
  ])("%j", (command, rest, seen) => {
    expect(parted(command)).toEqual({ rest, seen: seen as [string, string][] });
  });
});
