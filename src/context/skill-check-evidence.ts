/**
 * What code can count about one use of a skill, before any model is asked:
 * commands the skill names that failed, the user's corrections, steps tried
 * again and again, tools it asks for that were never called.
 */

import type { AgentStep, CallStep, Step, UserStep } from "./skill-check-steps";

const FENCED = /```([^\n`]*)\n([\s\S]*?)```/g;
const INLINE = /`([^`\n]+)`/g;
const PROGRAMS =
  "pal bun bunx npx npm pnpm yarn node deno python python3 uv pip git gh docker curl make cargo go".split(
    " "
  );
const HEAD_WORDS = 6;
const TRIED_AGAIN = 2;

const isShell = (language: string) => /^(?:bash|sh|shell|zsh|console)$/.test(language);

const isPlainWord = (word: string) => /^(?!\.+$)[\w.~/][\w.~/:@-]*$/.test(word);

const saysNotThere = (failure: string) =>
  /command not found|no such file or directory|cannot find module|unknown (?:command|option|argument|subcommand)|is not recognized|no tool '|does not exist/i.test(
    failure
  );

const saysItDeparts = (text: string) =>
  /\b(?:the skill|SKILL\.md)\b[^.\n]{0,80}\b(?:wrong|outdated|stale|does(?:n't| not)|no longer|missing)\b|\b(?:instead of|deviat\w+ from|not following|skipp?(?:ed|ing))\b[^.\n]{0,60}\bskill\b/i.test(
    text
  );

const toolsNamedIn = (skillText: string) =>
  skillText.match(/\b(?:AskUserQuestion|WebSearch|WebFetch|TodoWrite|mcp__\w+)\b/g) ?? [];

const segmentsOf = (command: string) =>
  command
    .split(/&&|\|\||[;|\n]/)
    .map((part) => part.trim().replace(/^(?:\w+=\S*\s+)+/, ""));

const wordsOf = (command: string) => command.replace(/^\$\s+/, "").split(/\s+/);

/** The words of a command up to its first flag, quote or placeholder; null for a lone word. */
function headOf(command: string): string | null {
  const words = wordsOf(command);
  const stop = words.findIndex((word) => !isPlainWord(word));
  const head = words.slice(0, stop === -1 ? HEAD_WORDS : Math.min(stop, HEAD_WORDS));

  return head.length >= 2 ? head.join(" ") : null;
}

const startsProgram = (command: string) => PROGRAMS.includes(wordsOf(command)[0]);

/** Every command the skill tells the agent to run, as its first plain words. */
export function namedCommands(skillText: string): string[] {
  const fenced = Array.from(skillText.matchAll(FENCED), ([, language, body]) =>
    segmentsOf(body).filter((line) => isShell(language.trim()) || startsProgram(line))
  );
  const inline = Array.from(
    skillText.replaceAll(FENCED, "").matchAll(INLINE),
    ([, span]) => segmentsOf(span).filter(startsProgram)
  );
  const heads = [...fenced, ...inline].flat().map(headOf);

  return withoutBareGroups([...new Set(heads.filter((head) => head !== null))]);
}

const startsWith = (command: string, head: string) =>
  command === head || command.startsWith(`${head} `);

const BARE_WORDS = 2;

/** `tool group` says nothing about a skill that also names `tool group action`. */
const withoutBareGroups = (heads: readonly string[]) =>
  heads.filter(
    (head) =>
      head.split(" ").length > BARE_WORDS ||
      !heads.some((other) => other !== head && startsWith(other, head))
  );

function headRunBy({ input }: CallStep, heads: readonly string[]): string | undefined {
  const segments = segmentsOf(input);

  return heads.find((head) => segments.some((part) => startsWith(part, head)));
}

export interface Evidence {
  /** Calls of a command the skill names that failed. */
  failed: CallStep[];
  /** Those of them that failed because something the skill names is not there. */
  missing: CallStep[];
  corrected: UserStep[];
  /** Commands the skill names that failed more than once. */
  retried: string[];
  /** Commands and tools the skill names that never ran. */
  unused: string[];
  /** Where the agent says it departs from the skill. */
  deviated: AgentStep[];
}

const isCall = (step: Step): step is CallStep => step.kind === "call";

/** A failure is the skill's when the call ran a command it names; two in one step is trying again. */
function failuresOf(calls: readonly CallStep[], heads: readonly string[]) {
  const failed = calls.filter(
    (call) => call.failure !== null && headRunBy(call, heads) !== undefined
  );
  const tries = Map.groupBy(failed, (call) => String(headRunBy(call, heads)));

  return {
    failed,
    missing: failed.filter((call) => saysNotThere(call.failure ?? "")),
    retried: [...tries].flatMap(([head, own]) =>
      own.length >= TRIED_AGAIN ? [head] : []
    ),
  };
}

function unusedOf(
  skillText: string,
  calls: readonly CallStep[],
  heads: readonly string[]
) {
  const ran = new Set(calls.map((call) => headRunBy(call, heads)));
  const called = new Set(calls.map((call) => call.tool));
  const tools = new Set(toolsNamedIn(skillText));

  return [
    ...heads.filter((head) => !ran.has(head)),
    ...[...tools].filter((tool) => !called.has(tool)),
  ];
}

const isCorrection = (step: Step): step is UserStep =>
  step.kind === "user" && ["corrected", "repeated"].includes(step.reaction ?? "");

const isDeparture = (step: Step): step is AgentStep =>
  step.kind === "agent" && saysItDeparts(step.text);

/** `steps` are those after the load; the request before it says nothing about the skill. */
export function evidenceIn(skillText: string, steps: readonly Step[]): Evidence {
  const heads = namedCommands(skillText);
  const calls = steps.filter(isCall);

  return {
    ...failuresOf(calls, heads),
    corrected: steps.filter(isCorrection),
    unused: unusedOf(skillText, calls, heads),
    deviated: steps.filter(isDeparture),
  };
}

/** Something a check can be built on: one failed command alone is often only an empty search. */
export const isClear = ({ missing, corrected, retried, deviated }: Evidence) =>
  missing.length + corrected.length + retried.length + deviated.length > 0;

const slashed = (path: string) => path.replaceAll("\\", "/");

const folderOf = (skill: string) => `skills/${skill.split(":").at(-1)}/`;

/** The message after which the skill left its last trace: a command it names, or a file of its folder. */
export function lastSignOf(
  skill: string,
  skillText: string,
  steps: readonly Step[]
): number {
  const heads = namedCommands(skillText);
  const isTrace = (call: CallStep) =>
    slashed(call.input).includes(folderOf(skill)) || headRunBy(call, heads) !== undefined;

  return steps.filter(isCall).findLast(isTrace)?.turn ?? 0;
}

/** A command that names a script runs it; one that names a document reads it. */
const readsIt = ({ tool }: CallStep, file: string) =>
  tool === "Read" || /\.(?:mdx?|txt)$/i.test(file);

/** Which of the skill's other files the agent opened in these steps. */
export function filesReadIn(
  skill: string,
  files: readonly string[],
  steps: readonly Step[]
): string[] {
  const opened = steps.filter(isCall).filter((call) => call.failure === null);
  const names = ({ input }: CallStep, file: string) =>
    slashed(input).includes(folderOf(skill)) &&
    ["/", " "].some((before) => slashed(input).includes(`${before}${file}`));

  return files.filter((file) =>
    opened.some((call) => readsIt(call, file) && names(call, file))
  );
}
