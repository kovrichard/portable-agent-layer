import { describe, expect, test } from "bun:test";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { protectedWriteReason } from "../src/safety/shell-writes";

/** Every path but /dev/null counts as protected, so the answer is the first file the commands write. */
function firstFileWritten(commands: string[]): string | null {
  return protectedWriteReason(commands, (path) =>
    path === resolve("/dev/null") ? null : resolve(path)
  );
}

function expectWrite(commands: string | string[], file: string): void {
  expect(firstFileWritten([commands].flat())).toBe(resolve(file));
}

function expectNoWrite(commands: string | string[]): void {
  expect(firstFileWritten([commands].flat())).toBeNull();
}

describe("a program that changes the files it is given", () => {
  test.each([
    ["rm -f /x/a", "/x/a"],
    ["rmdir /x/a", "/x/a"],
    ["mv /x/a /y/b", "/x/a"],
    ["tee /x/a", "/x/a"],
    ["touch /x/a", "/x/a"],
    ["mkdir -p /x/a", "/x/a"],
    ["truncate -s 0 /x/a", "/x/a"],
    ["chmod 600 /x/a", "/x/a"],
    ["chown me /x/a", "/x/a"],
    ["shred /x/a", "/x/a"],
    ["unzip a.zip -d /x", "/x"],
    ["tar -xf a.tar -C /x", "/x"],
    ["patch /x/a fix.diff", "/x/a"],
    ['touch "/x/my file"', "/x/my file"],
    ["touch '/x/my file'", "/x/my file"],
  ])("%s", expectWrite);

  test("dd, in the folder it runs in", () => expectWrite(["cd /x", "dd of=a"], "/x"));

  test("an option is not one of the files", () =>
    expectWrite(["cd /x", "rm -v /y/a"], "/y/a"));

  test.each(["cat /x/a", "ls /x", "wc -l /x/a", "echo rm /x/a", "echo /x/a -delete"])(
    "not %s",
    expectNoWrite
  );
});

describe("a copy or a link writes only its destination", () => {
  test.each(["cp", "rsync -a", "install -m 600", "ln -s"])("%s", (program) => {
    expectWrite(`${program} /x/a /y/to`, "/y/to");
    expectWrite(`${program} /x/a /x/b /y/to`, "/y/to");
  });
});

describe("an editor writes its file only when it edits in place", () => {
  test.each([
    "sed -i s/a/b/ /x/a",
    "sed -Ei s/a/b/ /x/a",
    "sed -i.bak s/a/b/ /x/a",
    "sed --in-place s/a/b/ /x/a",
    "perl -i fix.pl /x/a",
    "ruby -i fix.rb /x/a",
  ])("%s", (command) => expectWrite(command, "/x/a"));

  test.each([
    "sed -n 1,2p /x/a",
    "sed s/x-i/y/ /x/a",
    "perl fix.pl /x/a",
    "ruby fix.rb /x/a",
    "grep -i word /x/a",
  ])("not %s", expectNoWrite);
});

describe("find writes the folder it searches only when it acts on what it finds", () => {
  test.each([
    "find /x -name a -delete",
    "find /x -exec rm {} +",
    "find /x -execdir rm {} +",
  ])("%s", (command) => expectWrite(command, "/x"));

  test.each(["find /x -name a", "find . -newer /x/a -delete"])("not %s", expectNoWrite);
});

describe("what stands before a command does not hide it", () => {
  test.each([
    "sudo",
    "env",
    "nice",
    "time",
    "command",
    "nohup",
    "env A=1",
    "my_var2=1",
    "2>/dev/null",
    "> /dev/null",
  ])("%s rm", (prefix) => expectWrite(`${prefix} rm /x/a`, "/x/a"));

  test("nor does a redirect before its files", () =>
    expectWrite("rm > /dev/null /x/a", "/x/a"));

  test.each(["man", "which"])("not %s rm", (prefix) =>
    expectNoWrite(`${prefix} rm /x/a`)
  );
});

describe("a program that acts on what the commands before it name", () => {
  test.each(["xargs rm", "sh", "bash", "zsh", "dash", "source vars.sh", ". vars.sh"])(
    "%s",
    (reader) => {
      expectWrite(["cat '/x/list'", reader], "/x/list");
      expectNoWrite(["cat list", reader, "cat /x/a"]);
    }
  );

  test.each(["sh", "bash", "zsh", "dash"])(
    "not %s, when a path only stands in a quoted sentence",
    (shell) => expectNoWrite(["echo 'see /x/a for more'", shell])
  );

  test.each(["wc -l", "sort"])("not %s", (reader) =>
    expectNoWrite(["cat /x/list", reader])
  );
});

describe("a redirect writes its target", () => {
  test.each([
    "echo a > /x/a",
    "echo a >/x/a",
    "echo a >> /x/a",
    "ls 2>/x/a",
    "ls 12>/x/a",
    "ls 2>> /x/a",
    "ls &>/x/a",
  ])("%s", (command) => expectWrite(command, "/x/a"));

  test.each(["cat < /x/a", 'echo "a >/x/a"'])("not %s", expectNoWrite);

  test.each(["ls > 2", "ls 2>&1 > out", "ls >&2.log"])(
    "%s, in the folder it runs in",
    (command) => expectWrite(["cd /x", command], "/x")
  );

  test.each(["ls 2>&1", "ls >&2", "ls 12>&34"])(
    "not %s, which joins streams",
    (command) => expectNoWrite(["cd /x", command])
  );
});

describe("the home folder is found in every spelling", () => {
  test.each([
    "~",
    "$HOME",
    `\${HOME}`,
    "$env:USERPROFILE",
    "%USERPROFILE%",
    "%userprofile%",
  ])("%s", (home) => {
    expectWrite(`touch ${home}/a`, `${homedir()}/a`);
    expectWrite(`rm ${home}`, homedir());
  });

  test.each(["~other/a", "$HOMEBREW/a"])("not %s", (path) =>
    expectNoWrite(`touch ${path}`)
  );

  test("not in the middle of a path", () => expectWrite("touch /x/~/a", "/x/~/a"));
});
