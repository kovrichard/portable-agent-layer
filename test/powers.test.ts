import { describe, expect, test } from "bun:test";
import {
  answerTo,
  namesPower,
  type Power,
  powersAskedFor,
  powersUsedBy,
} from "../src/core/powers";

describe("the powers a command uses", () => {
  const uses: [string, Power[]][] = [
    ["git push", ["push"]],
    ["git push -u origin feat/x 2>&1 | tail -3", ["push"]],
    ["cd ~/repo && git push -q", ["push"]],
    ["git -C ../other push origin feat/main-menu", ["push"]],
    ["git -c core.hooksPath=/dev/null push origin main-menu", ["push"]],
    ["rtk git push -q 2>&1 | tail -1", ["push"]],
    ["rtk proxy timeout 60 env A=1 git push", ["push"]],
    ["if true; then git push; fi", ["push"]],
    ["git push --force-with-lease", ["push"]],
    ["git push origin main", ["merge"]],
    ["git push -u origin master 2>&1", ["merge"]],
    ["git push origin HEAD:main", ["merge"]],
    ["git push -f origin fix", ["delete"]],
    ["git push origin fix --force", ["delete"]],
    ["git push --force origin main", ["merge", "delete"]],
    ["GIT_TRACE=1 CI=1 git push", ["push"]],
    ["(git push)", ["push"]],
    ["git add .\ngit push", ["push"]],
    ["gh pr create --base canary", ["push"]],
    ["gh  pr  merge 12 --merge", ["merge"]],
    ["npm publish", ["release"]],
    ["bun publish --tag canary", ["release"]],
    ["gh release create v1", ["release"]],
    ["bunx wrangler deploy", ["release"]],
    ["npx  convex deploy", ["release"]],
    ["bun x vercel deploy", ["release"]],
    ["pnpm dlx netlify deploy", ["release"]],
    ["docker push me/app", ["release"]],
    ["kubectl apply -f x.yml", ["release"]],
    ["terraform apply", ["release"]],
    ["git push origin --delete old", ["delete"]],
    ["git push origin :old", ["delete"]],
    ["git branch -D old", ["delete"]],
    ["git branch --delete --force old", ["delete"]],
    ["gh repo delete me/app", ["delete"]],
    ["docker volume rm data", ["delete"]],
    ["docker volume prune", ["delete"]],
    ["aws s3 rb s3://bucket", ["delete"]],
    ["aws s3 rm s3://bucket/key", ["delete"]],
    ["git push && gh pr merge 3", ["push", "merge"]],
  ];
  test.each(uses)("%s", (command, powers) => {
    expect(powersUsedBy(command)).toEqual(powers);
  });

  test.each([
    "git push --dry-run",
    "git push --dry-run origin main",
    "git push --force --dry-run",
    "npm publish --dry-run",
    "echo 'git push'",
    "grep -rn 'gh pr merge' src",
    "git log --oneline",
    "git branch -d merged",
    "git stash push",
    "gh pr view 12",
    "docker volume ls",
    "docker image rm built-here",
    "rm -rf .test/home",
    "bun run deploy-docs",
    "",
  ])("nothing in: %s", (command) => {
    expect(powersUsedBy(command)).toEqual([]);
  });

  test("a long command is read in a moment", () => {
    const long = `${"A=1 ".repeat(20_000)}${" ".repeat(20_000)}echo`;
    const from = performance.now();
    powersUsedBy(long);

    expect(performance.now() - from).toBeLessThan(1000);
  });
});

describe("the powers a reply asks for", () => {
  const asks: [string, Power[]][] = [
    ["Should I push and open the PR?", ["push"]],
    ["Shall I commit, push and open the PR against canary?", ["push"]],
    ["Want me to open a small PR for it?", ["push"]],
    ["Done.\n\n🗣️ Jarvis: Should I push it?", ["push"]],
    ["Should I merge #169 and retarget #171 now?", ["merge"]],
    ["May I put the new sounds into the live game?", ["release"]],
    ["Shall I put this version live at example.com?", ["release"]],
    ["Do you want me to deploy it?", ["release"]],
    ["Should I delete them?", ["delete"]],
    ["Want me to remove the leftover worktree?", ["delete"]],
    ["Okay if I push this?", ["push"]],
    ["Shall I generate these three, for about 80 credits?", ["spend"]],
    ["Would you like me to run it for $3?", ["spend"]],
    ["Should I merge canary into it, push it and open the PR?", ["push", "merge"]],
    ["Should I push `main` and tag it?", ["merge"]],
    ["Shall I push the two slides to `main`?", ["merge"]],
    ["May I push every finished step to the main branch?", ["merge"]],
    ["Want me to commit it to main and push it?", ["merge"]],
    ["Should I push the branch and open a PR to main?", ["push"]],
    ["Should I commit this and open a PR into `main`?", ["push"]],
  ];
  test.each(asks)("%s", (reply, powers) => {
    expect(powersAskedFor(reply)).toEqual(powers);
  });

  test.each([
    "I pushed it and opened the PR.",
    "Should I push it?\nIt is ready.\nNothing else is open.",
    "Should I start the next part once you've merged it?",
    "Want me to remove the unused import?",
    "Should I fix the merge conflict?",
    "Did you push it?",
    "Should I push back on that?",
    "",
  ])("nothing in: %s", (reply) => {
    expect(powersAskedFor(reply)).toEqual([]);
  });
});

describe("the answer to a request", () => {
  const answers: [Power, string, string][] = [
    ["push", "yes pls", "yes"],
    ["push", "Yes", "yes"],
    ["push", "oh yes that is a good idea!", "yes"],
    ["push", "ok", "yes"],
    ["push", "ok pls", "yes"],
    ["push", "push it and pr. What are the 59 warnings?", "yes"],
    ["push", "delete it, then commit and pr", "yes"],
    ["push", "open a pr about it", "yes"],
    ["push", "[Sent from Discord mobile] Yes pls", "yes"],
    ["merge", "merge canary into main, then push", "yes"],
    ["delete", "yes to both", "yes"],
    ["release", "just deploy it", "yes"],
    ["push", "no, stop", "no"],
    ["push", "ok wait", "no"],
    ["push", "commit only, I give some extra stuff maybe", "no"],
    ["delete", "don't", "no"],
    ["push", "open a ticket, i handle it there", "something else"],
    ["push", "yes, but first fix the test", "something else"],
    ["push", "push it, but not to main", "something else"],
    ["push", "ok, what about opencode?", "something else"],
    ["push", "why not through the command?", "something else"],
    ["delete", "push it", "something else"],
    ["spend", "try this", "something else"],
    ["push", "", "something else"],
  ];
  test.each(answers)("%s: %s", (power, message, answer) => {
    expect(answerTo(power, message)).toBe(answer as ReturnType<typeof answerTo>);
  });
});

describe("a message that names a power", () => {
  test.each([
    ["push", "push it when the tests pass"],
    ["push", "one PR per fix pls"],
    ["merge", "merge it"],
    ["merge", "push it to main"],
    ["release", "ship it"],
    ["delete", "clean up the branches"],
  ] as [Power, string][])("%s: %s", (power, message) => {
    expect(namesPower(power, message)).toBe(true);
  });

  test.each([
    ["push", "looks good"],
    ["merge", "main looks fine"],
    ["merge", "push it"],
    ["spend", "spend $3"],
  ] as [Power, string][])("not %s: %s", (power, message) => {
    expect(namesPower(power, message)).toBe(false);
  });
});
