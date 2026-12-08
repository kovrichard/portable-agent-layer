import { beforeEach, describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { appendEvent } from "../src/bronze/events";
import type { Finding } from "../src/cli/doctor/finding";
import {
  hookErrorFindings,
  lastClaudeSuccessAt,
  loginExpiryFindings,
  migrationFindings,
  updateFinding,
} from "../src/cli/doctor/health";
import {
  apiKeyFindings,
  cursorPlanFinding,
  leakedEnvFindings,
  oauthTokenFindings,
  routeFinding,
} from "../src/cli/doctor/inference";
import { palEnvPath } from "../src/core/pal-env";
import { reload } from "../src/core/settings";
import { loginCacheFile, readLoginCache } from "../src/inference/login-cache";
import { debugHome } from "./lib/fake-spawn";
import { freshTestDir } from "./lib/test-home";

const NOW = Date.parse("2026-10-04T19:00:00Z");
const LOG_IN_AGAIN = {
  say: "Log the Claude CLI in again",
  command: "claude auth login",
  external: true,
};
const LOGIN_NOTICE = "Claude login failed, so PAL's background calls to Claude stop";
const MINUTE = 60_000;
const at = (minutesAgo: number) => NOW - minutesAgo * MINUTE;
const noToken = { now: NOW };

describe("hook errors", () => {
  test("one warning per failing hook, with its count and newest message", () => {
    const findings = hookErrorFindings(
      [
        { source: "rating", count: 3, last: "timed out", lastAt: at(5) },
        { source: "agenda", count: 1, last: "bad json", lastAt: at(5) },
      ],
      noToken
    );

    expect(findings.map((f) => f.id)).toEqual([
      "hook-errors.rating",
      "hook-errors.agenda",
    ]);
    expect(findings[0].severity).toBe("warn");
    expect(findings[0].title).toContain("3 times");
    expect(findings[0].title).toContain("timed out");
  });

  test("says how long ago the newest failure was, so a fixed one reads as old", () => {
    const title = (minutesAgo: number) =>
      hookErrorFindings(
        [{ source: "rating", count: 1, last: "boom", lastAt: at(minutesAgo) }],
        noToken
      )[0].title;

    expect(title(45)).toContain("last 45m ago");
    expect(title(150)).toContain("last 2h ago");
  });

  test("no errors passes", () => {
    expect(hookErrorFindings([], noToken)[0].severity).toBe("ok");
  });

  const expiredLogin = {
    source: "inference",
    count: 38,
    last: "Failed to authenticate: OAuth session expired and could not be refreshed",
    lastAt: at(75),
  };

  const rejectedBy = (auth: string) => ({
    ...expiredLogin,
    lastMessage: `caller=rating sessionId=s1 auth=${auth} exited=1 binary=claude`,
  });

  test("an expired native login fails and says to log in again, never mentioning a token", () => {
    const [finding] = hookErrorFindings([rejectedBy("native")], noToken);

    expect(finding.severity).toBe("fail");
    expect(finding.title).toContain("38");
    expect(finding.fix).toEqual(LOG_IN_AGAIN);
    expect(finding.notice).toBe(LOGIN_NOTICE);
    expect(hookErrorFindings([rejectedBy("token")], noToken)[0].notice).toBe(
      LOGIN_NOTICE
    );
  });

  test("a line logged before spawns were tagged reads as the native login", () => {
    const [finding] = hookErrorFindings([expiredLogin], noToken);
    expect(finding.fix?.command).toBe("claude auth login");
  });

  test("a background call that succeeded after the last rejection clears it", () => {
    const loggedInAgain = { ...noToken, lastClaudeSuccessAt: () => at(10) };
    const [finding] = hookErrorFindings([rejectedBy("native")], loggedInAgain);

    expect(finding.severity).toBe("ok");
    expect(finding.id).toBe("hook-errors.inference");
    expect(finding.title).toContain("log in again");
  });

  test.each([
    ["before", 90],
    ["at the same moment as", 75],
  ])("a success %s the last rejection does not clear it", (_, minutesAgo) => {
    const stillFailing = { ...noToken, lastClaudeSuccessAt: () => at(minutesAgo) };

    expect(hookErrorFindings([rejectedBy("native")], stillFailing)[0].severity).toBe(
      "fail"
    );
  });

  test("looks up the last success only for a rejected login", () => {
    let lookups = 0;
    const counting = {
      ...noToken,
      lastClaudeSuccessAt: () => {
        lookups += 1;

        return 0;
      },
    };
    hookErrorFindings(
      [{ source: "rating", count: 1, last: "boom", lastAt: at(5) }],
      counting
    );

    expect(lookups).toBe(0);
  });

  test("a rejected token fails and says to renew it", () => {
    const [finding] = hookErrorFindings([rejectedBy("token")], noToken);

    expect(finding.severity).toBe("fail");
    expect(finding.id).toBe("hook-errors.inference");
    expect(finding.fix).toMatchObject({ external: true });
    expect(finding.title).toContain("last 1h ago");
    expect(finding.fix?.command).toBe("claude setup-token");
    expect(finding.fix?.say).toContain("CLAUDE_CODE_OAUTH_TOKEN was rejected");
  });
});

describe("the Claude login expiry", () => {
  const HOUR_S = 3600;
  const DAY_S = 24 * HOUR_S;
  const login = (secondsLeft: number | null) => ({
    checkedAt: new Date(NOW).toISOString(),
    loggedIn: true,
    authMethod: "claude.ai",
    expiresAt: null,
    expiresAtEpoch: secondsLeft === null ? null : Math.floor(NOW / 1000) + secondsLeft,
  });
  const expiry = (secondsLeft: number | null) =>
    loginExpiryFindings(login(secondsLeft), NOW);
  const expiringWarning = (title: string): Finding[] => [
    { id: "claude-login.expiry", severity: "warn", title, fix: LOG_IN_AGAIN },
  ];

  test("more than 7 days left says nothing", () => {
    expect(expiry(8 * DAY_S)).toEqual([]);
    expect(expiry(7 * DAY_S + 1)).toEqual([]);
  });

  test("7 days or fewer left warns in days", () => {
    expect(expiry(7 * DAY_S)).toEqual(expiringWarning("Claude login expires in 7d"));
    expect(expiry(3 * DAY_S + 5 * 60)).toEqual(
      expiringWarning("Claude login expires in 3d")
    );
  });

  test("under a day left warns in hours", () => {
    expect(expiry(DAY_S - 1)).toEqual(expiringWarning("Claude login expires in 23h"));
    expect(expiry(5 * HOUR_S + 5 * 60)).toEqual(
      expiringWarning("Claude login expires in 5h")
    );
  });

  test("a broken login fails with the reason, and the session is told until it is fixed", () => {
    const broken = {
      ...login(null),
      loggedIn: false,
      failure: "claude auth status exited with 1",
    };

    expect(loginExpiryFindings(broken, NOW)).toEqual([
      {
        id: "claude-login.expiry",
        severity: "fail",
        title: "Claude login failed: claude auth status exited with 1",
        fix: LOG_IN_AGAIN,
        notice: LOGIN_NOTICE,
      },
    ]);
  });

  test("an expired login fails and says to log in again", () => {
    const expired: Finding[] = [
      {
        id: "claude-login.expiry",
        severity: "fail",
        title: "Claude login expired",
        fix: LOG_IN_AGAIN,
        notice: LOGIN_NOTICE,
      },
    ];

    expect(expiry(-HOUR_S)).toEqual(expired);
    expect(expiry(0)).toEqual(expired);
    expect(expiry(1)).toEqual(expiringWarning("Claude login expires in 0h"));
  });

  test("no cache or no expiry says nothing", () => {
    expect(loginExpiryFindings(null, NOW)).toEqual([]);
    expect(expiry(null)).toEqual([]);
  });

  test("measures against the current time when given none", () => {
    debugHome(import.meta.file);
    writeFileSync(loginCacheFile(), JSON.stringify(login(-HOUR_S)), "utf-8");

    expect(loginExpiryFindings(readLoginCache())[0].severity).toBe("fail");
  });
});

describe("the optional CLAUDE_CODE_OAUTH_TOKEN", () => {
  test("says nothing when no token is set anywhere", () => {
    expect(oauthTokenFindings({}, {})).toEqual([]);
  });

  test("a well-formed token passes, from the shell or from the file", () => {
    expect(oauthTokenFindings({ CLAUDE_CODE_OAUTH_TOKEN: "abc" }, {})[0].severity).toBe(
      "ok"
    );
    expect(oauthTokenFindings({}, { CLAUDE_CODE_OAUTH_TOKEN: "abc" })[0].severity).toBe(
      "ok"
    );
  });

  test.each([
    ["empty in the file", {}, { CLAUDE_CODE_OAUTH_TOKEN: "" }],
    ["empty in the shell", { CLAUDE_CODE_OAUTH_TOKEN: "" }, {}],
    ["a space inside", {}, { CLAUDE_CODE_OAUTH_TOKEN: "abc def" }],
    ["a stray quote", { CLAUDE_CODE_OAUTH_TOKEN: 'abc"' }, {}],
  ])("warns when malformed: %s", (_label, shell, file) => {
    const ids = oauthTokenFindings(shell, file).map((f) => f.id);
    expect(ids).toContain("oauth.malformed");
  });

  test("warns when the shell's copy shadows a different one in the file", () => {
    const findings = oauthTokenFindings(
      { CLAUDE_CODE_OAUTH_TOKEN: "tok-shell-A1" },
      { CLAUDE_CODE_OAUTH_TOKEN: "tok-file-B2" }
    );
    expect(findings.map((f) => f.id)).toEqual(["oauth.shadowed"]);
    expect(findings[0].title).not.toContain("tok-");
  });

  test("the same token in both places passes", () => {
    const findings = oauthTokenFindings(
      { CLAUDE_CODE_OAUTH_TOKEN: "same" },
      { CLAUDE_CODE_OAUTH_TOKEN: "same" }
    );
    expect(findings.map((f) => f.severity)).toEqual(["ok"]);
  });
});

describe("pending migrations", () => {
  test("each warns, with the command that runs it", () => {
    const [finding] = migrationFindings([
      { id: "v9-x", description: "Move the thing", detail: "2 files", ownerRun: false },
    ]);

    expect(finding.severity).toBe("warn");
    expect(finding.title).toContain("Move the thing (2 files)");
    expect(finding.fix?.command).toBe("pal cli migrate");
  });

  test("one its owner runs warns apart, with the command that runs only it", () => {
    const [, finding] = migrationFindings([
      { id: "v13-x", description: "Move the file", ownerRun: true },
    ]);

    expect(finding.severity).toBe("warn");
    expect(finding.id).toBe("owner-migration.v13-x");
    expect(finding.fix?.command).toBe("pal cli migrate v13-x");
  });

  test("the owner's moves get one summary that says why they are manual and that 1.0 needs them", () => {
    const findings = migrationFindings([
      { id: "v9-x", description: "Move the thing", ownerRun: false },
      { id: "v13-x", description: "Move the file", ownerRun: true },
      { id: "v14-x", description: "Move the stores", ownerRun: true },
    ]);

    expect(findings.map((f) => f.id)).toEqual([
      "owner-migrations",
      "migration.v9-x",
      "owner-migration.v13-x",
      "owner-migration.v14-x",
    ]);
    expect(findings[0].title).toStartWith(
      "2 data moves wait for you, required before PAL 1.0"
    );
    expect(findings[0].title).toContain("a verified backup is taken first");
    expect(findings[0].title).toContain("pal cli migrate --undo <id>");
    expect(findings[0].fix?.say).toStartWith(
      "Close every agent session and the control room, wait 20 seconds, then run each one below from a plain terminal"
    );
    expect(findings[0].notice).toBe("2 data moves wait for you, required before PAL 1.0");
    expect(findings.slice(1).every((f) => f.notice === undefined)).toBe(true);
  });

  test("one waiting move is named in the singular", () => {
    const [summary] = migrationFindings([
      { id: "v13-x", description: "Move the file", ownerRun: true },
    ]);

    expect(summary.notice).toStartWith("1 data move waits for you");
  });

  test("moves PAL runs on its own get no summary", () => {
    const findings = migrationFindings([
      { id: "v9-x", description: "Move the thing", ownerRun: false },
    ]);

    expect(findings.map((f) => f.id)).toEqual(["migration.v9-x"]);
  });
});

describe("a waiting update", () => {
  const cache = (available: boolean) => ({
    checkedAt: "2026-10-04T00:00:00Z",
    available,
    current: "1.0.0",
    latest: "1.0.1",
    mode: "package" as const,
  });

  test("warns with both versions and the update command", () => {
    const finding = updateFinding(cache(true));

    expect(finding.severity).toBe("warn");
    expect(finding.title).toContain("1.0.1");
    expect(finding.title).toContain("1.0.0");
    expect(finding.fix?.command).toBe("pal cli update");
  });

  test("none waiting passes", () => {
    expect(updateFinding(cache(false)).severity).toBe("ok");
    expect(updateFinding(null).severity).toBe("ok");
  });
});

describe("variables that only PAL's own subprocesses should carry", () => {
  test("a leak into the shell fails, with the command that clears it", () => {
    const findings = leakedEnvFindings({ PAL_INFERENCE_DEPTH: "2" }, "linux");

    const depth = findings.find((f) => f.id === "env.PAL_INFERENCE_DEPTH");
    expect(depth?.severity).toBe("fail");
    expect(depth?.fix?.command).toBe("unset PAL_INFERENCE_DEPTH");
  });

  test("on Windows the command is PowerShell's", () => {
    const [finding] = leakedEnvFindings({ PAL_SPAWNED_INFERENCE: "1" }, "win32").filter(
      (f) => f.severity === "fail"
    );

    expect(finding.fix?.command).toBe("Remove-Item Env:PAL_SPAWNED_INFERENCE");
  });

  test("a clean shell passes", () => {
    expect(leakedEnvFindings({}, "linux").every((f) => f.severity === "ok")).toBe(true);
  });
});

describe("API keys", () => {
  const finding = (id: string, shell = {}, file = {}) =>
    apiKeyFindings(shell, file).find((f) => f.id === `key.${id}`);

  test("an unset inference key is optional and says what it unlocks", () => {
    const anthropic = finding("PAL_ANTHROPIC_API_KEY");

    expect(anthropic?.severity).toBe("optional");
    expect(anthropic?.title).toContain("claude CLI");
  });

  test.each(["PAL_GEMINI_API_KEY", "PAL_FYZZ_API_KEY"])(
    "an unset skill key is not advertised: %s",
    (name) => {
      expect(finding(name)).toBeUndefined();
    }
  );

  test.each(["PAL_ANTHROPIC_API_KEY", "PAL_GEMINI_API_KEY", "PAL_FYZZ_API_KEY"])(
    "a key only in ~/.pal/.env passes: %s",
    (name) => {
      expect(finding(name, {}, { [name]: "from-file" })?.severity).toBe("ok");
    }
  );

  test.each([
    ["missing from the file", undefined, "never see it", "Move it to"],
    ["duplicated in the file", "shell-value", "duplicated in", "Remove it from"],
    ["different in the file", "file-value", "overrides the different", "Remove it from"],
  ])(
    "a key set in the shell warns when it is %s",
    (_case, fileValue, consequence, advice) => {
      for (const name of ["PAL_ANTHROPIC_API_KEY", "PAL_FYZZ_API_KEY"]) {
        const file = fileValue === undefined ? {} : { [name]: fileValue };
        const shellKey = finding(name, { [name]: "shell-value" }, file);

        expect(shellKey?.severity).toBe("warn");
        expect(shellKey?.title).toContain(consequence);
        expect(shellKey?.fix?.say).toContain(advice);
        expect(JSON.stringify(shellKey)).not.toContain("-value");
      }
    }
  );
});

describe("inference route", () => {
  test("names the model background inference will use", () => {
    const finding = routeFinding({
      agent: "codex",
      route: "codex-spawn",
      reason: "codex binary on PATH",
      model: "gpt-6-luna",
    });

    expect(finding?.title).toBe(
      "Inference: codex-spawn on gpt-6-luna (codex binary on PATH)"
    );
  });

  test("an API route names its model too", () => {
    const finding = routeFinding({
      agent: "claude",
      route: "anthropic-api",
      reason: "fallback",
      model: "haiku",
    });

    expect(finding?.title).toContain("anthropic-api on haiku");
  });
});

describe("cursor plan", () => {
  const about = (model: string, tier: string) =>
    `About Cursor CLI\n\nCLI Version         1.0\nModel               ${model}\nSubscription Tier   ${tier}\nOS                  linux (x64)\n`;

  test("a free plan with a named model warns and says to switch to Auto", () => {
    const finding = cursorPlanFinding(about("GPT-5.6 Luna 272K Low", "Free"));

    expect(finding?.severity).toBe("warn");
    expect(finding?.title).toContain("GPT-5.6 Luna 272K Low");
    expect(finding?.fix?.say).toContain("Auto");
  });

  test("a free plan on Auto passes", () => {
    expect(cursorPlanFinding(about("Auto", "Free"))?.severity).toBe("ok");
  });

  test("a paid plan with a named model passes", () => {
    expect(cursorPlanFinding(about("GPT-5.6 Luna 272K Low", "Pro"))?.severity).toBe("ok");
  });

  test("unreadable output gives no finding", () => {
    expect(cursorPlanFinding("")).toBeNull();
  });
});

describe("~/.pal/.env", () => {
  const expiredLogin = {
    source: "inference",
    count: 2,
    last: "Failed to authenticate: OAuth session expired and could not be refreshed",
    lastAt: Date.now(),
  };
  let home: string;

  beforeEach(() => {
    home = freshTestDir(import.meta.file);
    process.env.PAL_HOME = home;
    delete process.env.CLAUDE_CODE_OAUTH_TOKEN;
  });

  test("a rejected token is renewed in ~/.pal/.env", () => {
    const [finding] = hookErrorFindings([
      { ...expiredLogin, lastMessage: "caller=rating auth=token exited=1" },
    ]);
    expect(finding.fix?.say).toContain(palEnvPath());
  });

  test("a token in ~/.pal/.env is read by default", () => {
    writeFileSync(palEnvPath(), "CLAUDE_CODE_OAUTH_TOKEN=from-pal-env\n");
    expect(oauthTokenFindings({}).map((f) => f.id)).toEqual(["oauth"]);
  });

  test("an inference key in ~/.pal/.env passes, and a missing one points there", () => {
    writeFileSync(palEnvPath(), "PAL_ANTHROPIC_API_KEY=from-pal-env\n");
    const findings = apiKeyFindings({});
    const byId = (id: string) => findings.find((f) => f.id === id);

    expect(byId("key.PAL_ANTHROPIC_API_KEY")?.severity).toBe("ok");
    expect(byId("key.PAL_OPENAI_API_KEY")?.fix?.say).toContain(palEnvPath());
  });

  test("a shipped skill's key is read from ~/.pal/.env by default", () => {
    writeFileSync(palEnvPath(), "PAL_GEMINI_API_KEY=from-pal-env\n");
    const findings = apiKeyFindings({});
    const byId = (id: string) => findings.find((f) => f.id === id);

    expect(byId("key.PAL_GEMINI_API_KEY")?.severity).toBe("ok");
    expect(byId("key.PAL_XAI_API_KEY")).toBeUndefined();
  });
});

describe("the last background call to Claude that logged in", () => {
  beforeEach(() => {
    process.env.PAL_HOME = freshTestDir(import.meta.file);
    reload();
  });

  const call = (minutesAgo: number, fields: Record<string, unknown>) =>
    appendEvent("inference_call", fields, {
      ts: new Date(Date.now() - minutesAgo * MINUTE).toISOString(),
    });

  test("is the newest Claude call without a failure", () => {
    call(30, { route: "claude-spawn", failure: null });
    call(5, { route: "claude-spawn", failure: "login rejected" });
    call(3, { route: "codex-spawn", failure: null });

    expect(Math.round((Date.now() - lastClaudeSuccessAt(Date.now())) / MINUTE)).toBe(30);
  });

  test("counts only inference calls, not System One judge calls", () => {
    appendEvent(
      "judge_call",
      { route: "claude-spawn", failure: null },
      { ts: new Date(Date.now() - 2 * MINUTE).toISOString() }
    );

    expect(lastClaudeSuccessAt(Date.now())).toBe(0);
  });

  test("is 0 when none did in the last day", () => {
    call(25 * 60, { route: "claude-spawn", failure: null });

    expect(lastClaudeSuccessAt(Date.now())).toBe(0);
  });
});
