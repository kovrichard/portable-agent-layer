import { describe, expect, test } from "bun:test";
import { homedir } from "node:os";
import { resolve } from "node:path";
import {
  INTO_REAL_AGENTS,
  realAgentDirsAtRisk,
  sandboxEnv,
  sandboxRefusal,
} from "../src/cli/install-guard";
import { agentDirOverrides } from "../src/core/paths";

const SANDBOX = "/tmp/pal-sandbox-test";
const allRedirected = Object.fromEntries(
  agentDirOverrides().map(({ env }) => [env, `${SANDBOX}/${env}`])
);

describe("sandboxRefusal", () => {
  test("a sandboxed PAL home with the real agent folders is refused, naming each folder", () => {
    const refusal = sandboxRefusal(["install"], { PAL_HOME: SANDBOX });

    expect(refusal).toContain(`PAL_HOME is ${SANDBOX}`);
    expect(refusal).toContain(resolve(homedir(), ".claude"));
    expect(refusal).toContain("bun run sandbox <dir> -- cli init");
  });

  test("only the folders left unredirected are at risk", () => {
    const { PAL_CLAUDE_DIR: _claude, ...rest } = allRedirected;

    expect(realAgentDirsAtRisk({ PAL_HOME: SANDBOX, ...rest })).toEqual([
      resolve(homedir(), ".claude"),
    ]);
  });

  test.each([
    ["the default PAL home", { PAL_HOME: resolve(homedir(), ".pal") }, []],
    ["no PAL_HOME at all", {}, []],
    ["every agent folder redirected too", { PAL_HOME: SANDBOX, ...allRedirected }, []],
    [
      "the user saying the real folders are meant",
      { PAL_HOME: SANDBOX },
      [INTO_REAL_AGENTS],
    ],
    [
      "the reinstall after an update",
      { PAL_HOME: SANDBOX, PAL_UPDATED_FROM: "1.0.0" },
      [],
    ],
  ])("goes on with %s", (_label, env, argv) => {
    expect(sandboxRefusal(argv, env)).toBeNull();
  });
});

describe("sandboxEnv", () => {
  test("puts the PAL home and every agent folder inside the sandbox, laid out as in a home", () => {
    const env = sandboxEnv(SANDBOX);

    expect(env.PAL_HOME).toBe(resolve(SANDBOX, ".pal"));
    expect(env.PAL_CLAUDE_DIR).toBe(resolve(SANDBOX, ".claude"));
    expect(env.PAL_OPENCODE_DIR).toBe(resolve(SANDBOX, ".config", "opencode"));
    expect(realAgentDirsAtRisk(env)).toEqual([]);
  });
});
