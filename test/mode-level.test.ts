import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { eventsSince } from "../src/bronze/events";
import { modeCommand } from "../src/cli/mode";
import { chooseLevel } from "../src/cli/mode-level";
import { promptMode } from "../src/cli/setup-mode";
import { modeFor } from "../src/context/mode";
import { lastUnaskedPeriod } from "../src/context/unasked-report";
import { MODES } from "../src/core/modes";
import { raw, reload, settingsPath } from "../src/core/settings";
import { runCommand } from "../src/tools/lib/command";
import { addProject, checkout, freshBindingsHome } from "./lib/bindings-fixture";
import { answerGitAsNotACheckout } from "./lib/fake-git";

answerGitAsNotACheckout(import.meta.path);

const RIGHT = "\x1b[C";

let shop: string;

function terminal(here: boolean): void {
  for (const stream of [process.stdin, process.stdout])
    Object.defineProperty(stream, "isTTY", { value: here, configurable: true });
}

beforeEach(async () => {
  terminal(false);
  mkdirSync(freshBindingsHome(import.meta.file), { recursive: true });
  reload();
  shop = checkout("shop");
  await addProject("shop", shop);
});

async function mode(...args: string[]): Promise<{ code: number; text: string }> {
  const out = spyOn(console, "log").mockImplementation(() => {});
  const err = spyOn(console, "error").mockImplementation(() => {});

  try {
    const code = await runCommand(modeCommand, args, ["pal", "cli", "mode"]);
    const lines = [...out.mock.calls, ...err.mock.calls].map((call) => call.join(" "));

    return { code, text: lines.join("\n") };
  } finally {
    out.mockRestore();
    err.mockRestore();
  }
}

/** Types into the slider as a person at a terminal would, and returns what it drew. */
async function typing(keys: string, ask: () => Promise<unknown>) {
  terminal(true);
  const drawn: string[] = [];
  const write = spyOn(process.stdout, "write").mockImplementation((chunk) => {
    drawn.push(String(chunk));

    return true;
  });
  const quiet = [
    spyOn(process.stdin, "resume").mockImplementation(() => process.stdin),
    spyOn(process.stdin, "pause").mockImplementation(() => process.stdin),
  ];

  try {
    const answer = ask();
    process.stdin.emit("data", Buffer.from(keys));

    return { answer: await answer, drawn: Bun.stripANSI(drawn.join("")) };
  } finally {
    write.mockRestore();

    for (const spy of quiet) spy.mockRestore();
    terminal(false);
  }
}

describe("pal cli mode set", () => {
  test.each(MODES)("sets a project to %s", async (level) => {
    const { code, text } = await mode("set", level, "--project", "shop");

    expect(code).toBe(0);
    expect(text).toStartWith(`shop: ${level}`);
    expect(modeFor(shop)).toBe(level);
  });

  test("leaves the other projects and the default alone", async () => {
    await mode("set", "proactive", "--default");
    await mode("set", "autonomous", "--project", "shop");

    expect(raw().mode).toEqual({
      default: "proactive",
      projects: { shop: "autonomous" },
    });
  });

  test("keeps a project apart whose name holds a dot", async () => {
    await addProject("my.site", checkout("my.site"));
    await mode("set", "proactive", "--project", "shop");
    await mode("set", "delivering", "--project", "my.site");

    expect(raw().mode?.projects).toEqual({ shop: "proactive", "my.site": "delivering" });
  });

  test("records the change, so the report knows since when a project acts on its own", async () => {
    await mode("set", "delivering", "--project", "shop");

    expect(eventsSince("setting", new Date(0))).toMatchObject([{ key: "mode.projects" }]);
    expect(lastUnaskedPeriod("shop")?.to).toBeNull();
  });

  test("says plainly that the top two levels are not switched on yet", async () => {
    const saidFor = async (level: string) => (await mode("set", level, "--default")).text;

    expect(await saidFor("delivering")).toContain("Not switched on yet");
    expect(await saidFor("autonomous")).toContain("Not switched on yet");
    expect(await saidFor("proactive")).not.toContain("Not switched on yet");
    expect(await saidFor("reactive")).not.toContain("Not switched on yet");
  });

  test.each([
    [["set", "bold"], "bold is no level"],
    [["set", "proactive", "--project", "nope"], "no project is named nope"],
    [["set", "proactive", "--project", "shop", "--default"], "pick one"],
  ])("refuses %p and changes nothing", async (args, why) => {
    const { code, text } = await mode(...args);

    expect(code).toBe(1);
    expect(text).toContain(why);
    expect(raw().mode).toBeUndefined();
  });
});

describe("pal cli mode without a level", () => {
  test("outside a terminal, says where things stand and what each level does", async () => {
    await mode("set", "proactive", "--project", "shop");
    const { text } = await mode("--project", "shop");

    expect(text).toStartWith(
      "shop: proactive\nDefault, for projects without their own level: reactive\n"
    );

    for (const level of MODES) expect(text).toContain(`\n  ${level}`);
  });

  test("in a terminal, moves from the current level with the arrow keys", async () => {
    await mode("set", "proactive", "--default");
    const { drawn } = await typing(`${RIGHT}\r`, () => mode("--default"));

    expect(drawn).toContain("How much should PAL do on its own by default?");
    expect(drawn).toEndWith("│  Delivering\n");
    expect(raw().mode?.default).toBe("delivering");
  });

  test("changes nothing when skipped", async () => {
    await typing("\x03", () => mode("--default"));

    expect(raw().mode).toBeUndefined();
  });
});

describe("the question at setup", () => {
  test("starts on reactive, so Enter alone keeps PAL to what was asked", async () => {
    const { answer, drawn } = await typing("\r", promptMode);

    expect(answer).toBe(true);
    expect(drawn).toContain("Does what you asked and offers the rest.");
    expect(raw().mode).toEqual({ default: "reactive" });
  });

  test("keeps the level the person moved to", async () => {
    await typing(`${RIGHT}\r`, promptMode);

    expect(raw().mode).toEqual({ default: "proactive" });
  });

  test("is asked again when skipped", async () => {
    const { answer } = await typing("\x03", promptMode);

    expect(answer).toBe(true);
    expect(raw().mode).toBeUndefined();
  });

  test("is not asked twice", async () => {
    writeFileSync(settingsPath(), JSON.stringify({ mode: { default: "proactive" } }));
    reload();
    terminal(true);

    expect(await promptMode()).toBe(false);
  });

  test("stays silent and reactive where nobody can answer, as in an unattended update", async () => {
    expect(await promptMode()).toBe(false);
    expect(raw().mode).toBeUndefined();
    expect(modeFor(shop)).toBe("reactive");
  });
});

test("the slider offers every level, in order", async () => {
  const { answer, drawn } = await typing("4\r", () => chooseLevel("Which?", "reactive"));

  expect(answer).toBe("autonomous");
  expect(drawn).toMatch(/Reactive\s+Proactive\s+Delivering\s+Autonomous/);
});
