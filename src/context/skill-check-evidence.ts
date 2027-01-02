/**
 * What code can count about one use of a skill, before any model is asked:
 * commands the skill names that failed, the user's corrections, steps tried
 * again and again, tools it asks for that were never called.
 */

interface UserStep {
  kind: "user";
  turn: number;
  text: string;
  reaction: string | null;
}

interface AgentStep {
  kind: "agent";
  turn: number;
  text: string;
}

export interface CallStep {
  kind: "call";
  turn: number;
  tool: string;
  /** The shell command, or the arguments of any other tool. */
  input: string;
  /** Why it failed, null when it ran. */
  failure: string | null;
}

export type Step = UserStep | AgentStep | CallStep;

const SHELL_FENCE = /^(?:bash|sh|shell|zsh|console)$/;
const FENCED = /```([^\n`]*)\n([\s\S]*?)```/g;
const INLINE = /`([^`\n]+)`/g;
const PLAIN_WORD = /^(?!\.+$)[\w.~/][\w.~/:@-]*$/;
const PROGRAMS = new Set(
  "pal bun bunx npx npm pnpm yarn node deno python python3 uv pip git gh docker curl make cargo go".split(
    " "
  )
);
const HEAD_WORDS = 6;
const TOOLS = /\b(?:AskUserQuestion|WebSearch|WebFetch|TodoWrite|mcp__\w+)\b/g;
const ENV_PREFIX = /^(?:\w+=\S*\s+)+/;
const NOT_THERE =
  /command not found|no such file or directory|cannot find module|unknown (?:command|option|argument|subcommand)|is not recognized|no tool '|does not exist/i;
const DEVIATES =
  /\b(?:the skill|SKILL\.md)\b[^.\n]{0,80}\b(?:wrong|outdated|stale|does(?:n't| not)|no longer|missing)\b|\b(?:instead of|deviat\w+ from|not following|skipp?(?:ed|ing))\b[^.\n]{0,60}\bskill\b/i;
const SHOWN = 160;
const TRIED_AGAIN = 2;

const segmentsOf = (command: string) =>
  command.split(/&&|\|\||[;|\n]/).map((part) => part.trim().replace(ENV_PREFIX, ""));

/** The words of a command up to its first flag, quote or placeholder; null for a lone word. */
function headOf(command: string): string | null {
  const words = command.replace(/^\$\s+/, "").split(/\s+/);
  const stop = words.findIndex((word) => !PLAIN_WORD.test(word));
  const head = words.slice(0, stop === -1 ? HEAD_WORDS : Math.min(stop, HEAD_WORDS));

  return head.length >= 2 ? head.join(" ") : null;
}

const startsProgram = (command: string) =>
  PROGRAMS.has(command.replace(/^\$\s+/, "").split(/\s+/)[0]);

/** Every command the skill tells the agent to run, as its first plain words. */
export function namedCommands(skillText: string): string[] {
  const fenced = Array.from(skillText.matchAll(FENCED), ([, language, body]) =>
    segmentsOf(body).filter(
      (line) => SHELL_FENCE.test(language.trim()) || startsProgram(line)
    )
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
  /** Commands the skill names that failed. */
  failed: string[];
  /** Those of them that failed because something the skill names is not there. */
  missing: string[];
  corrected: string[];
  /** Commands the skill names that failed more than once. */
  retried: string[];
  /** Commands and tools the skill names that never ran. */
  unused: string[];
  /** Where the agent says it departs from the skill. */
  deviated: string[];
}

const shown = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, SHOWN);

const isCall = (step: Step): step is CallStep => step.kind === "call";

/** A failure is the skill's when the call ran a command it names; two in one step is trying again. */
function failuresOf(calls: readonly CallStep[], heads: readonly string[]) {
  const named = calls.filter(
    (call) => call.failure !== null && headRunBy(call, heads) !== undefined
  );
  const line = ({ input, failure }: CallStep) =>
    `${shown(input)} → ${shown(failure ?? "")}`;
  const steps = Map.groupBy(named, (call) => headRunBy(call, heads));

  return {
    failed: named.map(line),
    missing: named.filter((call) => NOT_THERE.test(call.failure ?? "")).map(line),
    retried: [...steps]
      .filter(([, tries]) => tries.length >= TRIED_AGAIN)
      .map(([step, tries]) => `${step}: failed ${tries.length} times`),
  };
}

function unusedOf(
  skillText: string,
  calls: readonly CallStep[],
  heads: readonly string[]
) {
  const ran = new Set(calls.map((call) => headRunBy(call, heads)));
  const called = new Set(calls.map((call) => call.tool));
  const tools = new Set(skillText.match(TOOLS) ?? []);

  return [
    ...heads.filter((head) => !ran.has(head)),
    ...[...tools].filter((tool) => !called.has(tool)),
  ];
}

const isCorrection = (step: Step) =>
  step.kind === "user" && ["corrected", "repeated"].includes(step.reaction ?? "");

/** `steps` are those after the load; the request before it says nothing about the skill. */
export function evidenceIn(skillText: string, steps: readonly Step[]): Evidence {
  const heads = namedCommands(skillText);
  const calls = steps.filter(isCall);

  return {
    ...failuresOf(calls, heads),
    corrected: steps.flatMap((step) =>
      isCorrection(step) && step.kind === "user" ? [shown(step.text)] : []
    ),
    unused: unusedOf(skillText, calls, heads),
    deviated: steps.flatMap((step) => {
      const said = step.kind === "agent" ? DEVIATES.exec(step.text)?.[0] : undefined;

      return said ? [shown(said)] : [];
    }),
  };
}

/** Something a check can be built on: one failed command alone is often only an empty search. */
export const isClear = ({ missing, corrected, retried, deviated }: Evidence) =>
  missing.length + corrected.length + retried.length + deviated.length > 0;

/** The message after which the skill left its last trace: a command it names, or a file of its folder. */
export function lastSignOf(
  skill: string,
  skillText: string,
  steps: readonly Step[]
): number {
  const heads = namedCommands(skillText);
  const folder = `skills/${skill.split(":").at(-1)}/`;
  const isTrace = (call: CallStep) =>
    call.input.replaceAll("\\", "/").includes(folder) ||
    headRunBy(call, heads) !== undefined;

  return steps.filter(isCall).findLast(isTrace)?.turn ?? 0;
}
