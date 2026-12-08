import { readdirSync } from "node:fs";

// Stryker switches a mutant on through an in-process global, which a child process
// never sees. These suites drive the code under test with Bun.spawn, so their mutants
// score as uncovered no matter how well they assert — leaving them out keeps the ring
// honest instead of padding it with phantom survivors.
const SUBPROCESS_SUITES = new Set([
  "test/cli.spawn.test.ts",
  "test/copilot-context-injection.spawn.test.ts",
  "test/export.spawn.test.ts",
  "test/flagship-author.spawn.test.ts",
  "test/import-merge.spawn.test.ts",
  "test/install-smoke.spawn.test.ts",
  "test/ledger-hooks.spawn.test.ts",
  "test/package-publish.spawn.test.ts",
  "test/project-cli.spawn.test.ts",
  "test/rtk-wrap.spawn.test.ts",
  "test/security-tool-names.spawn.test.ts",
  "test/skill-doctor-cli.spawn.test.ts",
  "test/skill-link.spawn.test.ts",
  "test/spawn-guard.spawn.test.ts",
  "test/subagent-link.spawn.test.ts",
  // 2026-12-08: drives pal cli team as child processes; each static team-skills mutant reran it for nothing
  "test/team-cli.spawn.test.ts",
]);

// The sandbox lives under the gitignored .stryker-tmp/, where git lists no tracked files.
// The same goes for files ignorePatterns below leaves out of the sandbox, such as
// .claude/settings.json.
const SUITES_THAT_READ_THE_GIT_CHECKOUT = new Set([
  "test/check-exact-versions.spawn.test.ts",
  "test/dark-factory-no-repo-hooks.test.ts",
  "test/report-workflow.test.ts",
]);

function isInProcessSuite(file) {
  return (
    file.endsWith(".test.ts") &&
    !SUBPROCESS_SUITES.has(file) &&
    !SUITES_THAT_READ_THE_GIT_CHECKOUT.has(file)
  );
}

// The bun runner passes testFiles to `bun test` verbatim and never expands globs, so a
// pattern here silently matches nothing and the run dies on an inspector timeout.
const testFiles = readdirSync("test", { recursive: true })
  .map(String)
  .map((file) => `test/${file}`)
  .filter(isInProcessSuite)
  .sort();

// 2026-11-28: a diff run passes only the tests that import a mutated file, so a static
// mutant reruns those, not the whole suite. #407's run took 55 minutes and passed
// because 94 surviving static mutants timed out (counted as detected); scoped: 26 min, 67.
const scopedTestFiles = process.env.STRYKER_TEST_FILES
  ? JSON.parse(process.env.STRYKER_TEST_FILES)
  : null;

/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  plugins: ["@hughescr/stryker-bun-runner"],
  testRunner: "bun",
  coverageAnalysis: "perTest",
  // The ring is every module the suite can import: hook libraries and handlers, agent
  // tools, the CLI's commands and UI, and the shared target helpers. Everything left out
  // is an entrypoint the suite only reaches by spawning it (src/cli/index.ts,
  // src/hooks/*.ts), an OS/network/TTY boundary that is stubbed away before a mutant
  // could ever be observed, or a file a test reads as text, which instrumenting breaks.
  mutate: [
    "src/core/**/*.ts",
    "src/bronze/**/*.ts",
    // 2026-12-02: silver joined the medallion; its tables are mutation-tested like bronze
    "src/silver/**/*.ts",
    "src/inference/**/*.ts",
    "src/usage/**/*.ts",
    "src/knowledge/**/*.ts",
    "src/opinions/**/*.ts",
    "src/progress/**/*.ts",
    "src/sync/**/*.ts",
    // 2026-12-08: team memory (crypto, log, streams, skills) shipped outside the ring; it joins like sync
    "src/team/**/*.ts",
    "src/report/**/*.ts",
    "src/safety/**/*.ts",
    // 2026-12-04: the shield's guards decide what an agent may run; they lived outside the ring until now
    "src/incubator/**/*.ts",
    "src/context/**/*.ts",
    "src/hooks/lib/**/*.ts",
    "src/hooks/handlers/*.ts",
    "src/tools/**/*.ts",
    "src/cli/**/*.ts",
    "src/targets/log.ts",
    "src/targets/json-file.ts",
    "src/targets/config-backups.ts",
    "src/targets/pal-hook-command.ts",
    "src/targets/settings-merge.ts",
    "src/targets/auto-mode-merge.ts",
    "src/targets/hooks-template.ts",
    "src/targets/scaffold.ts",
    "src/targets/pal-docs.ts",
    "src/targets/symlink.ts",
    "src/targets/skills.ts",
    // 2026-12-08: installs team skills on every member's machine, so it is gated like skills.ts
    "src/targets/team-skills.ts",
    "src/targets/bulk-install.ts",
    "src/targets/context-files.ts",
    "src/targets/shipped-agents.ts",
    "src/targets/personal-subagents.ts",
    "src/targets/statusline.ts",
    "src/targets/skill-index.ts",
    "src/targets/claude/attribution.ts",
    "src/targets/claude/agents.ts",
    "src/targets/cursor/hooks.ts",
    "src/targets/codex/hooks.ts",
    "src/targets/codex/rules.ts",
    "src/targets/codex/statusline.ts",
    "src/targets/copilot/hooks.ts",
    "src/targets/agent-render.ts",
    "src/targets/vscode-settings.ts",
    "src/targets/opencode/permission.ts",
    "!src/inference/inference.ts",
    "!src/core/notify.ts",
    "!src/hooks/lib/stdin.ts",
    "!src/core/which.ts",
    "!src/cli/index.ts",
    "!src/cli/ask-line.ts",
    "!src/cli/server.ts",
    "!src/cli/setup-attribution.ts",
    "!src/cli/setup-auto-update.ts",
    "!src/cli/setup-identity.ts",
    "!src/cli/usage.ts",
    // Read as text by update-command.spawn.test.ts.
    "!src/hooks/handlers/update-check.ts",
    // Tools that are only ever spawned and now hold nothing but argv and one
    // library call — the same case as src/cli and src/hooks/*.ts above. Their
    // decisions live in src/tools/lib/, which is measured.
    "!src/tools/session-summary.ts",
    "!src/tools/agent/analyze.ts",
    "!src/tools/token-cost.ts",
    "!src/tools/agent/algorithm-reflect.ts",
    "!src/tools/skill-doctor.ts",
    // Not glue: ~25 spawned subcommands that read a project, transform it, write
    // it back and print. The transforms they call are in src/tools/lib/project-isc.ts,
    // which is measured; what stays here is the read/write/print around them.
    "!src/tools/agent/project.ts",
    // The ratchet that stood here is empty as of 2026-09-06 (ISC-21): every module
    // that measured >=90% no-coverage on 2026-08-18 has since been given in-process
    // tests. Nothing goes back on it — a module that cannot be reached in-process
    // gets a library extracted from it instead.
  ],
  concurrency: Number(process.env.STRYKER_CONCURRENCY ?? 4),
  bun: {
    testFiles: scopedTestFiles?.length ? scopedTestFiles : testFiles,
    bunArgs: ["--isolate"],
    timeout: 120000,
    // Loading the whole suite pushes the runner's inspector handshake past its 5s default.
    inspectorTimeout: 60000,
  },
  reporters: ["clear-text", "progress", "html"],
  // Ratchet. `break` applies to whatever a run mutates, and the only run that gates
  // anything is the diff one — CI never runs the whole ring. Raise it after the
  // modules a change touches measure above the new number
  // (`bunx stryker run --mutate <file>`); lower it only with the reason written here.
  //
  // Do not re-baseline by running the whole ring: 766 of its mutants are static
  // (module-load code Stryker cannot map perTest coverage onto), so it re-runs the
  // full suite for each and takes ~45 minutes to move this number by ~3 points.
  //   rung 1 — 2026-08-18: 54.87% ring -> break 50
  //   rung 2 — 2026-08-18: 58.77% ring -> break 54
  //            (src/targets/lib.ts 16.45% -> 63.67%, no-coverage 875 -> 183)
  //   rung 3 — 2026-08-18: 62.22% ring -> break 57  [last whole-ring measurement]
  //            (relationship.ts 0.00% -> 75.73%, synthesize.ts 1.79% -> 69.53%)
  //            since: context.ts 2.70% -> 63.24%, stop.ts 1.82% -> 77.27%
  //   rung 4 — 2026-10-13: diff runs -> break 70
  //            (last 11 PR branches scored 78-100%; only the older entity and
  //            event-log PRs, 62-69%, would have broken)
  //   rung 5 — 2026-11-20: diff runs -> break 80
  //            (a 156-file diff run scored 89.82%, 8192 mutants)
  thresholds: { high: 90, low: 80, break: 80 },
  // Stryker copies the project into a sandbox with fs.copyFile, which throws ENOTSUP on a
  // symlink. Every entry below is either a symlink farm (agent config dirs, the installed
  // test homes, the vendored skill node_modules) or bulk the suite never reads.
  ignorePatterns: [
    // Kept, minus its one symlink: algorithm-review.test.ts asserts on the real presence
    // of .agents/skills/algorithm-update/SKILL.md to detect a maintainer checkout.
    ".agents/skills/klint-rules",
    ".claude",
    ".codex",
    ".cursor",
    // 2026-12-02: the CI scripts moved to .github/scripts and their tests import them
    ".github/*",
    "!.github/scripts",
    ".husky",
    ".opencode",
    ".test",
    "backups",
    "docs",
    "**/node_modules",
    "pal-export-*.zip",
  ],
  tempDirName: ".stryker-tmp",
  // Always clean: a crashed run otherwise leaves sandbox copies of biome.json behind,
  // which biome then rejects as nested root configurations.
  cleanTempDir: "always",
  htmlReporter: { fileName: "reports/mutation.html" },
};
