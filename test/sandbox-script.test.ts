import { describe, expect, test } from "bun:test";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { sandboxEnv } from "../.agents/scripts/sandbox";
import { agentDirOverrides } from "../src/core/paths";

const SANDBOX = "/tmp/pal-sandbox-test";

describe("sandboxEnv", () => {
  test("puts the PAL home inside the sandbox", () => {
    expect(sandboxEnv(SANDBOX).PAL_HOME).toBe(resolve(SANDBOX, ".pal"));
  });

  test("puts every agent folder inside the sandbox, laid out as in a home", () => {
    const env = sandboxEnv(SANDBOX);

    expect(env.PAL_CLAUDE_DIR).toBe(resolve(SANDBOX, ".claude"));
    expect(env.PAL_OPENCODE_DIR).toBe(resolve(SANDBOX, ".config", "opencode"));

    for (const { env: name } of agentDirOverrides())
      expect(env[name]?.startsWith(resolve(SANDBOX))).toBe(true);
  });

  test("moves VS Code's user settings, which Copilot's install writes, into the sandbox", () => {
    const env = sandboxEnv(SANDBOX);

    expect(env.XDG_CONFIG_HOME).toBe(resolve(SANDBOX, ".config"));
    expect(env.APPDATA).toBe(resolve(SANDBOX, "AppData", "Roaming"));
  });

  test("leaves nothing pointing at the real home", () => {
    const realHome = resolve(homedir());

    for (const value of Object.values(sandboxEnv(SANDBOX)))
      expect(value.startsWith(realHome)).toBe(false);
  });
});
