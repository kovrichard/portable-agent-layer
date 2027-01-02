import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { protectedWriteReason } from "../src/safety/shell-writes";

/** Every path counts as protected, so the answer is the file the code names if the code may write it. */
const fileAtRisk = (command: string) =>
  protectedWriteReason([command], (path) => resolve(path));

const expectWrite = (command: string) =>
  expect(fileAtRisk(command)).toBe(resolve("/x/a"));
const expectNoWrite = (command: string) => expect(fileAtRisk(command)).toBeNull();

describe("code given on the command line is read for writes", () => {
  test.each([
    "sh -c",
    "bash -c",
    "zsh -lc",
    "dash -c",
    "ksh -c",
    "fish -c",
    "sudo sh -c",
    "eval",
    "command eval",
  ])("%s", (runner) => {
    expectWrite(`${runner} 'rm /x/a'`);
    expectNoWrite(`${runner} 'cat /x/a'`);
  });

  test.each([
    "python -c",
    "python3 -c",
    "python3.14 -c",
    "sudo python3 -c",
    "node -e",
    "node -p",
    "node --eval",
    "bun -e",
    "deno -e",
    "perl -E",
    "ruby -e",
    "php -r",
  ])("%s", (runner) => {
    expectWrite(`${runner} 'unlink("/x/a")'`);
    expectNoWrite(`${runner} 'print("rm /x/a")'`);
  });
});

describe("code given on standard input is read for writes", () => {
  test.each([
    `python3 <<PY\nopen("/x/a", "w")\nPY`,
    `python3 << PY\nopen("/x/a", "w")\nPY`,
    `python3 <<-PY\nopen("/x/a", "w")\nPY`,
    `python3 - <<'PY'\nopen("/x/a", "w")\nPY`,
    `python3 - <<< 'open("/x/a", "w")'`,
  ])("%s", expectWrite);
});

describe("what only looks like code is not", () => {
  test.each([
    "python3 unlink_old.py /x/a",
    "python3 -u unlink_old.py /x/a",
    `git commit -m "run python3 -c open('/x/a','w')"`,
  ])("%s", expectNoWrite);
});

describe("a shell line inside the code writes its file", () => {
  test.each([
    "echo a > /x/a",
    "sed -i p /x/a",
    "sed  -i p /x/a",
    "perl -i fix.pl /x/a",
    "perl -pi fix.pl /x/a",
    "perl  -pi fix.pl /x/a",
  ])("%s", (line) => expectWrite(`bash -c '${line}'`));

  test.each(["sed -n p /x/a", "perl fix.pl /x/a"])("not %s", (line) =>
    expectNoWrite(`bash -c '${line}'`)
  );
});

describe("python opens a file for writing by its mode", () => {
  test.each([
    `open("/x/a", "w")`,
    `open("/x/a", "a")`,
    `open("/x/a", "x")`,
    `open("/x/a", "r+")`,
    `open ("/x/a", "wb")`,
  ])("%s", (code) => expectWrite(`python3 -c '${code}'`));

  test.each([`open("/x/a")`, `open("/x/a", "r")`, `open("/x/a", "rb")`])(
    "not %s",
    (code) => expectNoWrite(`python3 -c '${code}'`)
  );
});

describe("a python call that changes a file", () => {
  test.each([
    `Path("/x/a").write_text("b")`,
    `Path("/x/a").write_bytes(b)`,
    `Path("/x/a").rename("b")`,
    `Path("/x/a").rename ("b")`,
    `os.remove("/x/a")`,
    `os.rename("/x/a", "b")`,
    `os.makedirs("/x/a")`,
    `shutil.rmtree("/x/a")`,
    `shutil.move("/x/a", "b")`,
    `shutil.copy("b", "/x/a")`,
  ])("%s", (code) => expectWrite(`python3 -c '${code}'`));

  test.each([`Path("/x/a").read_text()`, `os.stat("/x/a")`])("not %s", (code) =>
    expectNoWrite(`python3 -c '${code}'`)
  );
});

describe("a javascript call that changes a file", () => {
  test.each([
    `writeFileSync("/x/a", "b")`,
    `appendFileSync("/x/a", "b")`,
    `unlinkSync("/x/a")`,
    `renameSync("/x/a", "b")`,
    `truncateSync("/x/a")`,
    `mkdirSync("/x/a")`,
    `Bun.write("/x/a", "b")`,
    `createWriteStream("/x/a").write("b")`,
    `createWriteStream("/x/a").write ("b")`,
  ])("%s", (code) => expectWrite(`node -e '${code}'`));

  test.each([`readFileSync("/x/a")`, `statSync("/x/a")`])("not %s", (code) =>
    expectNoWrite(`node -e '${code}'`)
  );
});
