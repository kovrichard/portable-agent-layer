/**
 * Whether the pushed commit's file tree already passed every required check
 * on a pull request, so the push run can release without testing it again.
 * Prints passed=true|false for $GITHUB_OUTPUT; any doubt prints false.
 */

import { spawnSync } from "node:child_process";

export interface CheckRun {
  name: string;
  conclusion: string | null;
  completedAt: string | null;
}

/** Every required check's latest run on the commit succeeded. */
export function allRequiredPassed(required: string[], runs: CheckRun[]): boolean {
  if (required.length === 0) return false;
  const latest = new Map<string, CheckRun>();

  for (const run of runs) {
    const seen = latest.get(run.name);
    if (!seen || (run.completedAt ?? "") > (seen.completedAt ?? ""))
      latest.set(run.name, run);
  }

  return required.every((name) => latest.get(name)?.conclusion === "success");
}

function run(command: string, args: string[]): string {
  const result = spawnSync(command, args, { encoding: "utf8" });
  if (result.status !== 0)
    throw new Error(`${command} ${args.join(" ")}: ${result.stderr}`);

  return result.stdout.trim();
}

const gh = (path: string, jq: string) =>
  run("gh", ["api", "--paginate", path, "--jq", jq]);
const treeOf = (sha: string) => run("git", ["rev-parse", `${sha}^{tree}`]);
const lines = (text: string) => text.split("\n").filter(Boolean);

function requiredChecks(repo: string, branch: string): string[] {
  return lines(
    gh(
      `repos/${repo}/rules/branches/${branch}`,
      '.[] | select(.type == "required_status_checks") | .parameters.required_status_checks[].context'
    )
  );
}

/** The merged PR head and every commit GitHub ties to the push, that hold the same files. */
function sameTreeCommits(repo: string, sha: string): string[] {
  const parents = lines(run("git", ["rev-list", "--parents", "-n", "1", sha])).flatMap(
    (line) => line.split(" ").slice(1)
  );
  const pullHeads = lines(gh(`repos/${repo}/commits/${sha}/pulls`, ".[].head.sha"));
  const tree = treeOf(sha);

  return [...new Set([...parents, ...pullHeads])].filter((candidate) => {
    spawnSync("git", ["fetch", "--quiet", "origin", candidate]);

    try {
      return treeOf(candidate) === tree;
    } catch {
      return false;
    }
  });
}

function checkRuns(repo: string, sha: string): CheckRun[] {
  return lines(
    gh(
      `repos/${repo}/commits/${sha}/check-runs`,
      ".check_runs[] | {name, conclusion, completedAt: .completed_at} | @json"
    )
  ).map((line) => JSON.parse(line) as CheckRun);
}

function testedTree(repo: string, branch: string, sha: string): string | null {
  const required = requiredChecks(repo, branch);

  return (
    sameTreeCommits(repo, sha).find((candidate) =>
      allRequiredPassed(required, checkRuns(repo, candidate))
    ) ?? null
  );
}

if (import.meta.main) {
  const [repo, branch, sha] = process.argv.slice(2);
  let tested: string | null = null;

  try {
    if (repo && branch && sha) tested = testedTree(repo, branch, sha);
  } catch (err) {
    console.error(`tested-tree: ${(err as Error).message}`);
  }

  console.error(
    tested
      ? `tested-tree: ${sha} has the files ${tested} passed`
      : "tested-tree: run the tests"
  );
  console.log(`passed=${tested !== null}`);
}
