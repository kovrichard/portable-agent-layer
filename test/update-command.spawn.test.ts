import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { LiveRail } from "../src/cli/ui/live";
import { createStyle } from "../src/cli/ui/style";
import type { Terminal } from "../src/cli/ui/terminal";
import { downloadCommands, runUpdate } from "../src/cli/update-flow";
import { palPkg, paths } from "../src/core/paths";
import {
  checkForUpdate,
  checkNpm,
  checkPackage,
  clearUpdateCache,
  getUpdateNotice,
  isNewerRelease,
  startsNewMajor,
  type UpdateCache,
} from "../src/hooks/handlers/update-check";
import { SPAWN_HEAVY_TEST_MS } from "./lib/spawn-heavy";
import { freshTestDir } from "./lib/test-home";

setDefaultTimeout(SPAWN_HEAVY_TEST_MS);

const release = (mode: UpdateCache["mode"], available = true): UpdateCache =>
  ({ available, current: "0.89.0", latest: "0.90.0", mode }) as UpdateCache;

const pipe: Terminal = { rich: false, color: "none", unicode: true, width: 80 };

function updating(update: UpdateCache, code = 0, major = false, terminal = pipe) {
  let out = "";
  const ran: string[][] = [];
  const reinstalls: Record<string, string>[] = [];
  const style = createStyle(terminal);
  const result = runUpdate(
    {
      check: async () => update,
      run: async (cmd, args) => {
        ran.push([cmd, ...args]);

        return { code, output: "remote said no" };
      },
      reinstall: (env) => {
        reinstalls.push(env);

        return 0;
      },
      ...(major ? { major } : {}),
    },
    style,
    new LiveRail(style, (text) => {
      out += text;
    })
  );

  return { result, ran, reinstalls, output: () => out };
}

describe("pal cli update — the download", () => {
  test("re-pins the package, since a 0.x caret only allows patch bumps", () => {
    expect(downloadCommands(release("package")).map((c) => c.slice(0, 2))).toEqual([
      ["bun", ["add", "-g", "portable-agent-layer@0.90.0"]],
    ]);
  });

  test("fast-forwards a clone, never merging or resetting, then installs its lockfile", async () => {
    const run = updating(release("repo"));

    expect(await run.result).toBe(0);
    expect(run.ran).toEqual([
      ["git", "pull", "--ff-only"],
      ["bun", "install", "--frozen-lockfile"],
    ]);
    expect(new Set(downloadCommands(release("repo")).map((c) => c[2]))).toEqual(
      new Set([palPkg()])
    );
  });

  test("a clone whose pull fails installs nothing and does not reinstall", async () => {
    const run = updating(release("repo"), 1);

    expect(await run.result).toBe(1);
    expect(run.ran).toEqual([["git", "pull", "--ff-only"]]);
    expect(run.reinstalls).toEqual([]);
  });

  test("auto-detects repo mode via .git — no env var required", () => {
    const updateCheckSrc = readFileSync(
      resolve(import.meta.dir, "../src/hooks/handlers/update-check.ts"),
      "utf-8"
    );
    expect(updateCheckSrc).not.toContain("PAL_UPDATE_MODE");
    expect(updateCheckSrc).toContain('existsSync(resolve(palPkg(), ".git"))');
  });
});

describe("pal cli update — the flow", () => {
  test("says so and stops when PAL is the latest", async () => {
    const run = updating(release("package", false));

    expect(await run.result).toBe(0);
    expect(run.ran).toEqual([]);
    expect(run.reinstalls).toEqual([]);
    expect(run.output()).toContain("Already up to date: PAL 0.89.0 is the latest");
  });

  test("downloads, then reinstalls in a process that knows the old version", async () => {
    const run = updating(release("package"));

    expect(await run.result).toBe(0);
    expect(run.output()).toContain("PAL 0.89.0 -> 0.90.0");
    expect(run.output()).toContain("ok   Download: portable-agent-layer 0.90.0");
    expect(run.reinstalls).toEqual([{ PAL_UPDATED_FROM: "0.89.0" }]);
  });

  test("a failed download says how to retry, shows why, and does not reinstall", async () => {
    const run = updating(release("package"), 1);

    expect(await run.result).toBe(1);
    expect(run.reinstalls).toEqual([]);
    expect(run.output()).toContain(
      "fail Download: try: bun add -g portable-agent-layer@0.90.0"
    );
    expect(run.output()).toContain("remote said no");
  });
});

const majorRelease = (current: string, latest: string, available = true): UpdateCache =>
  ({ available, current, latest, mode: "package" }) as UpdateCache;

describe("pal cli update — a new major", () => {
  test("is not installed by a plain update, which names the command that takes it", async () => {
    const run = updating(majorRelease("0.117.0", "1.0.0"));

    expect(await run.result).toBe(0);
    expect(run.ran).toEqual([]);
    expect(run.reinstalls).toEqual([]);
    expect(run.output()).toEndWith(
      "warn PAL 1.0.0 is a new major release; this install stays on 0.117.0 -> pal cli update --major to take it\n\n"
    );
  });

  test("a rich terminal marks it as a warning and styles the command", async () => {
    const rich = { ...pipe, rich: true };
    const run = updating(majorRelease("0.117.0", "1.0.0"), 0, false, rich);

    expect(await run.result).toBe(0);
    expect(run.ran).toEqual([]);
    expect(run.output()).toContain(
      "PAL 1.0.0 is a new major release; this install stays on 0.117.0"
    );
    expect(run.output()).toContain("pal cli update --major");
    expect(run.output()).toContain("to take it");
    expect(run.output()).not.toContain("warn PAL");
  });

  test("is installed with --major", async () => {
    const run = updating(majorRelease("0.117.0", "1.0.0"), 0, true);

    expect(await run.result).toBe(0);
    expect(run.ran).toEqual([["bun", "add", "-g", "portable-agent-layer@1.0.0"]]);
    expect(run.reinstalls).toEqual([{ PAL_UPDATED_FROM: "0.117.0" }]);
  });

  test("counts the first number only, and a canary of the next major is one", () => {
    expect(startsNewMajor(majorRelease("0.117.0", "1.0.0"))).toBe(true);
    expect(startsNewMajor(majorRelease("0.117.0", "1.0.0-canary.1"))).toBe(true);
    expect(startsNewMajor(majorRelease("1.9.0", "2.0.0"))).toBe(true);
    expect(startsNewMajor(majorRelease("0.117.0", "0.118.0"))).toBe(false);
    expect(startsNewMajor(majorRelease("0.117.0", "0.118.0-canary.1"))).toBe(false);
    expect(startsNewMajor(majorRelease("1.0.0", "1.4.2"))).toBe(false);
  });

  test("needs a release that is actually newer and readable", () => {
    expect(startsNewMajor(majorRelease("0.117.0", "1.0.0", false))).toBe(false);
    expect(startsNewMajor(majorRelease("0.117.0", "abc1234 (ahead)"))).toBe(false);
    expect(startsNewMajor(majorRelease("2.0.0", "1.0.0"))).toBe(false);
  });

  test("the check stores its verdict for the statusline scripts", async () => {
    process.env.PAL_HOME = freshTestDir(import.meta.file);
    process.env.PAL_PKG = freshTestDir(import.meta.file);
    writeFileSync(resolve(process.env.PAL_PKG, "package.json"), '{"version":"0.117.0"}');
    const npmSays = (version: string) =>
      (async () => Response.json({ version })) as unknown as typeof fetch;
    const stored = () =>
      JSON.parse(readFileSync(resolve(paths.cache(), "update-available.json"), "utf-8"));

    await checkForUpdate(true, "stable", npmSays("1.0.0"));
    expect(stored()).toMatchObject({ latest: "1.0.0", major: true });

    await checkForUpdate(true, "stable", npmSays("0.118.0"));
    expect(stored()).toMatchObject({ latest: "0.118.0", major: false });
  });

  test("the update notice names it as a major and the command that takes it", () => {
    process.env.PAL_HOME = freshTestDir(import.meta.file);
    writeFileSync(
      resolve(paths.cache(), "update-available.json"),
      JSON.stringify({ ...majorRelease("0.117.0", "1.0.0"), checkedAt: "" })
    );

    expect(getUpdateNotice()).toBe(
      "📦 PAL 1.0.0 is a new major release, installed only on request: pal cli update --major"
    );
  });
});

// After a successful update the cached update-available.json still says
// available:true (checkForUpdate(true) wrote it moments earlier). Without
// invalidation the greeting + CLI-close nag "Update available" for the full 1h
// TTL even though the user just updated. update() must clear the cache.
describe("pal cli update — clears stale update cache", () => {
  const src = readFileSync(resolve(import.meta.dir, "../src/cli/index.ts"), "utf-8");
  const home = freshTestDir(import.meta.file);

  test("update() calls clearUpdateCache after a successful update", () => {
    expect(src).toContain("clearUpdateCache");
  });

  test("clearUpdateCache removes the cache so no stale notice remains", () => {
    process.env.PAL_HOME = home;
    const fp = resolve(paths.cache(), "update-available.json");
    writeFileSync(
      fp,
      JSON.stringify({
        checkedAt: new Date().toISOString(),
        available: true,
        current: "0.59.0",
        latest: "0.60.0",
        mode: "package",
      })
    );
    expect(getUpdateNotice()).toContain("Update available");

    clearUpdateCache();

    expect(existsSync(fp)).toBe(false);
    expect(getUpdateNotice()).toBeNull();
  });
});

// Repo mode must not treat local unpushed commits as an available update.
// Regression: `available = localHash !== remoteHash` reported an update whenever
// HEAD diverged from origin/main in ANY direction — so a repo that was AHEAD of
// origin (unpushed commits) nagged "Update available: X → X". The fix keys off
// the behind-count (commits on origin/main we lack), not raw hash inequality.
describe("pal cli update — repo mode ignores local unpushed commits", () => {
  const home = freshTestDir(import.meta.file);
  const origin = freshTestDir(import.meta.file);
  const clone = freshTestDir(import.meta.file);

  const git = (cwd: string, ...args: string[]) =>
    spawnSync("git", args, { cwd, stdio: "ignore" });

  const commit = (cwd: string, version: string, msg: string) => {
    writeFileSync(resolve(cwd, "package.json"), JSON.stringify({ version }));
    git(cwd, "add", "-A");
    git(cwd, "commit", "-m", msg);
  };

  test("a clone ahead of origin/main reports no update", () => {
    git(origin, "init", "--bare", "-b", "main");
    git(clone, "init", "-b", "main");
    git(clone, "config", "user.email", "t@t.t");
    git(clone, "config", "user.name", "t");
    git(clone, "remote", "add", "origin", origin);
    commit(clone, "0.61.3", "base");
    git(clone, "push", "-u", "origin", "main");

    // Diverge locally: unpushed commit, version unchanged — the exact bug shape.
    // Touch a distinct file so the commit is real (identical package.json alone
    // would be a no-op commit and create no divergence).
    writeFileSync(resolve(clone, "work.txt"), "unpushed local change");
    commit(clone, "0.61.3", "local unpushed work");

    process.env.PAL_HOME = home;
    process.env.PAL_PKG = clone;
    clearUpdateCache();

    return checkForUpdate(true).then((result) => {
      expect(result.mode).toBe("repo");
      expect(result.available).toBe(false);
    });
  });
});

describe("pal cli update — repo mode follows the checked-out branch", () => {
  const home = freshTestDir(import.meta.file);
  const origin = freshTestDir(import.meta.file);
  const clone = freshTestDir(import.meta.file);

  const git = (cwd: string, ...args: string[]) =>
    spawnSync("git", args, { cwd, stdio: "ignore" });

  const commit = (cwd: string, version: string) => {
    writeFileSync(resolve(cwd, "package.json"), JSON.stringify({ version }));
    git(cwd, "add", "-A");
    git(cwd, "commit", "-m", version);
  };

  test("a clone on canary compares against origin/canary, not origin/main", () => {
    git(origin, "init", "--bare", "-b", "main");
    git(clone, "init", "-b", "main");
    git(clone, "config", "user.email", "t@t.t");
    git(clone, "config", "user.name", "t");
    git(clone, "remote", "add", "origin", origin);
    commit(clone, "0.114.0");
    git(clone, "switch", "-c", "canary");
    commit(clone, "0.115.0-canary.6");
    commit(clone, "0.115.0-canary.7");
    git(clone, "push", "-u", "origin", "canary");
    git(clone, "switch", "main");
    commit(clone, "0.114.1");
    git(clone, "push", "-u", "origin", "main");
    git(clone, "switch", "canary");
    git(clone, "reset", "--hard", "HEAD~1");

    process.env.PAL_HOME = home;
    process.env.PAL_PKG = clone;
    clearUpdateCache();

    return checkForUpdate(true).then((result) => {
      expect(result).toMatchObject({
        mode: "repo",
        available: true,
        current: "0.115.0-canary.6",
        latest: "0.115.0-canary.7",
      });
    });
  });
});

describe("isNewerRelease", () => {
  test("a newer npm latest is an update", () => {
    expect(isNewerRelease("0.107.0", "0.106.0")).toBe(true);
    expect(isNewerRelease("0.110.0", "0.99.1")).toBe(true);
  });

  test("an npm latest that lags a fresh release is no downgrade", () => {
    expect(isNewerRelease("0.106.0", "0.107.0")).toBe(false);
    expect(isNewerRelease("0.107.0", "0.107.0")).toBe(false);
  });

  test("a canary install stays until the stable release it leads to is out", () => {
    expect(isNewerRelease("0.107.0", "0.108.0-canary.3")).toBe(false);
    expect(isNewerRelease("0.108.0", "0.108.0-canary.3")).toBe(true);
  });
});

describe("pal cli update --canary", () => {
  function registry(version: string) {
    const asked: string[] = [];
    const fetchImpl = (async (url: string) => {
      asked.push(url);

      return Response.json({ version });
    }) as unknown as typeof fetch;

    return { asked, fetchImpl };
  }

  test("the stable release is the default channel", async () => {
    const { asked, fetchImpl } = registry("0.0.1");
    await checkNpm(undefined, fetchImpl);
    expect(asked).toEqual(["https://registry.npmjs.org/portable-agent-layer/latest"]);
  });

  test("asks npm for the canary tag and offers it when it is newer", async () => {
    const { asked, fetchImpl } = registry("999.0.0-canary.1");
    const update = await checkPackage("canary", fetchImpl);
    expect(asked).toEqual(["https://registry.npmjs.org/portable-agent-layer/canary"]);
    expect(update).toMatchObject({ available: true, latest: "999.0.0-canary.1" });
    expect(downloadCommands(update).map((c) => c.slice(0, 2))).toEqual([
      ["bun", ["add", "-g", "portable-agent-layer@999.0.0-canary.1"]],
    ]);
  });
});
