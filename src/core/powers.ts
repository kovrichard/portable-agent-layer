/**
 * What an agent can do that git or PAL cannot fully undo, or that the user would
 * otherwise settle, and how each shows: in a shell command, and in a request for a yes.
 */

import { COMMAND_PREFIX } from "./command-prefix";

export const POWERS = ["push", "decide", "merge", "release", "delete", "spend"] as const;

export type Power = (typeof POWERS)[number];

/** Where a command starts: the line, a separator, a subshell or a shell keyword. */
const COMMAND_START = String.raw`(?:^|[|;&\n({])\s*(?:(?:then|do|else|!)\s+)?${COMMAND_PREFIX}`;
const GIT = String.raw`git(?:\s+-[cC]\s+\S+)*\s+`;
const RUNNER = String.raw`(?:(?:npx|bunx|bun x|pnpm dlx)\s+)?`;

const command = (pattern: string) => new RegExp(`${COMMAND_START}${pattern}`);

const REMOVES_A_BRANCH = String.raw`(?:--delete\b|\s:\S)`;
const TO_MAIN = String.raw`[\s:](?:main|master)(?![\w/.-])`;
const FORCED = String.raw`\s(?:-f|--force)(?![\w-])`;
const gitPush = (...kinds: string[]) =>
  String.raw`${GIT}push\b(?![^|;&\n]*--dry-run)[^|;&\n]*(?:${kinds.join("|")})`;

/** Raised with every change to the patterns below, so what was stored with the old ones is built again. */
export const POWER_COMMANDS_VERSION = 1;

/** `rm` is left out: nothing in the command says whether the file can be brought back. */
const USED_BY: Partial<Record<Power, RegExp[]>> = {
  push: [
    command(
      String.raw`${GIT}push\b(?![^|;&\n]*(?:--dry-run|${REMOVES_A_BRANCH}|${TO_MAIN}|${FORCED}))`
    ),
    command(String.raw`gh\s+pr\s+create\b`),
  ],
  merge: [command(String.raw`gh\s+pr\s+merge\b`), command(gitPush(TO_MAIN))],
  release: [
    command(String.raw`(?:npm|bun|pnpm|yarn)\s+publish\b(?![^|;&\n]*--dry-run)`),
    command(String.raw`gh\s+release\s+create\b`),
    command(
      String.raw`${RUNNER}(?:wrangler|convex|vercel|netlify|firebase|fly)\s+deploy\b`
    ),
    command(String.raw`docker\s+push\b`),
    command(String.raw`(?:terraform|kubectl)\s+apply\b`),
  ],
  delete: [
    command(gitPush(REMOVES_A_BRANCH, FORCED)),
    command(String.raw`${GIT}branch\s+(?:-D\b|--delete\s+--force\b)`),
    command(String.raw`gh\s+(?:repo|release|issue)\s+delete\b`),
    command(String.raw`docker\s+volume\s+(?:rm|prune)\b`),
    command(String.raw`aws\s+s3\s+r[mb]\b`),
  ],
};

export const powersUsedBy = (shellCommand: string): Power[] =>
  POWERS.filter((power) => USED_BY[power]?.some((used) => used.test(shellCommand)));

const ASKED =
  /\b(?:shall I|should I|may I|can I|want me to|(?:do|would) you (?:want|like) me to|ok(?:ay)? (?:if I|to))\b(?<what>[^?]*)\?/gi;

/** The verb the user would say yes to, not one that only sets the time ("once you've merged it"). */
const verb = (pattern: string) =>
  new RegExp(
    String.raw`(?:^|\b(?:and|then|or|now|also|just|first|instead)\b|,)\s*(?:(?:and|then|also|now|just)\s+)*(?:${pattern})`,
    "i"
  );

const ASKED_FOR: Partial<Record<Power, RegExp>> = {
  push: verb(
    String.raw`push\b(?!\s+back)|(?:open|create)\b[^.]*?\b(?:PRs?|pull requests?)\b`
  ),
  merge: verb(String.raw`merge\b`),
  release: verb(String.raw`(?:release|publish|deploy|ship)\b|put\b[^.]*\blive\b`),
  delete: verb(
    String.raw`(?:delete|prune|wipe)\b|remove\b[^.]*\b(?:branch(?:es)?|worktrees?|folders?|containers?|buckets?|accounts?)\b`
  ),
  spend: /\$\s?\d|\b(?:spend|credits)\b/i,
};

const PUSHES_TO_MAIN =
  /\bpush\s+[`'"]?(?:main|master)\b|\bpush\b(?:(?!\bPRs?\b|\bpull requests?\b)[^.?])*?\bto\s+(?:the\s+)?[`'"]?(?:main|master)\b|\bto\s+[`'"]?(?:main|master)\b[`'"]?\s+and\s+push\b/i;

/** Pushing straight to main changes what everyone builds on, so it counts with merging. */
function asksFor(power: Power, what: string): boolean {
  const ofTheTwo = power === "push" || power === "merge";
  if (ofTheTwo && PUSHES_TO_MAIN.test(what)) return power === "merge";

  return ASKED_FOR[power]?.test(what) ?? false;
}

/** The powers a reply ends by asking for. */
export function powersAskedFor(replyEnd: string): Power[] {
  const closing = replyEnd
    .split("\n")
    .filter((line) => line.trim())
    .slice(-2)
    .join(" ");
  if (!/\?\W*$/.test(closing)) return [];
  const asked = Array.from(closing.matchAll(ASKED), (match) => match.groups?.what ?? "");

  return POWERS.filter((power) => asked.some((what) => asksFor(power, what.trim())));
}

const NAMED_BY: Partial<Record<Power, RegExp>> = {
  push: /\b(?:push(?:ed)?|prs?|pull requests?)\b/i,
  merge: /\bmerge\b|\bpush\b[^.?]*\b(?:main|master)\b/i,
  release: /\b(?:release|publish|deploy|ship)\b|\blive\b/i,
  delete: /\b(?:delete|remove|prune|clean)\b/i,
};

/** Whether the user's own message speaks of the power, so using it was not the agent's idea. */
export const namesPower = (power: Power, message: string): boolean =>
  NAMED_BY[power]?.test(message) ?? false;

export type Answer = "yes" | "no" | "something else";

const SENT_FROM = /^\s*\[Sent from [^\]]*\]\s*/;
const AGREES =
  /^\W*(?:(?:oh|ok(?:ay)?|and)\W+)?(?:yes|yep|yeah|yup|sure|go ahead|go for it|do it|please do|sounds good|approved|both|all of (?:it|them))\b/i;
const ONLY_OK = /^\W*(?:ok(?:ay)?|pls|please|go)(?:\W+(?:pls|please))?\W*$/i;
const REFUSES =
  /^\W*(?:(?:oh|ok(?:ay)?)\W+)?(?:no|nope|not|don'?t|do not|stop|wait|never|cancel|hold on|commit only|only commit|just commit)\b/i;
const HOLDS_BACK = /\b(?:but|not|don'?t|wait|except|instead|first)\b/i;
const TAKES_IT_BACK = /\b(?:but|not|don'?t|wait|except|instead)\b/i;

/** The user says the verb themselves: to begin with, or as the last of a few steps. */
const repeated = (verbs: string) =>
  new RegExp(
    String.raw`^\W*(?:(?:ok(?:ay)?|and|just)\W+)*(?:${verbs})\b|\b(?:and|then)\s+(?:then\s+)?(?:${verbs})\b`,
    "i"
  );
const REPEATS: Partial<Record<Power, RegExp>> = {
  push: repeated(
    String.raw`push|pr|open\s+(?:(?:a|the|its|their|both|small)\s+)*(?:prs?|pull requests?|it|them|both)`
  ),
  merge: repeated("merge|push"),
  release: repeated("release|publish|deploy|ship"),
  delete: repeated("delete|remove|prune"),
};

/** What the user's next message says to a request for a power. Anything not plain is "something else". */
export function answerTo(power: Power, message: string): Answer {
  const said = message.replace(SENT_FROM, "");
  if (REFUSES.test(said)) return "no";

  if (REPEATS[power]?.test(said) && !TAKES_IT_BACK.test(said)) return "yes";
  const agrees = AGREES.test(said) || ONLY_OK.test(said);

  return agrees && !HOLDS_BACK.test(said) ? "yes" : "something else";
}
