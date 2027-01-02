/**
 * What happened in a use of a skill, read from the stored text of its events,
 * and where in that text a quote stands: a check keeps the place, never a copy,
 * so forgetting the event reaches the check too.
 */

import type { EventText } from "../bronze/event-texts";
import type { LoggedEvent } from "../bronze/events";

/** The event a step was read from; a reply holds two pieces, its narration and its answer. */
export interface Source {
  id: string;
  ts: string;
  piece: number;
}

interface Placed {
  /** How many messages the user had sent since the load. */
  turn: number;
  source?: Source;
}

export interface UserStep extends Placed {
  kind: "user";
  text: string;
  reaction: string | null;
}

export interface AgentStep extends Placed {
  kind: "agent";
  text: string;
}

export interface CallStep extends Placed {
  kind: "call";
  tool: string;
  /** The shell command, or the arguments of any other tool. */
  input: string;
  /** Why it failed, null when it ran. */
  failure: string | null;
}

export type Step = UserStep | AgentStep | CallStep;

export const textOf = (value: unknown) => (typeof value === "string" ? value : "");

function inputOf(input: unknown): string {
  const command = (input as { command?: unknown } | null)?.command;

  return typeof command === "string" ? command : JSON.stringify(input ?? {});
}

function narrationOf(text: EventText): string {
  return Array.isArray(text.narration) ? text.narration.map(textOf).join("\n") : "";
}

const callText = (input: string, failure: string | null) =>
  failure ? `${input} → ${failure}` : input;

/** What a step says, without the words that only tell who said it. */
export const contentOf = (step: Step): string =>
  step.kind === "call" ? callText(step.input, step.failure) : step.text;

/** The same texts, straight from a stored event. */
function piecesOf(text: EventText): string[] {
  if (text.type === "turn") return [textOf(text.prompt)];

  if (text.type === "reply") return [narrationOf(text), textOf(text.reply)];

  return [callText(inputOf(text.input), textOf(text.reason))];
}

export function stepsOf(
  event: LoggedEvent,
  turn: number,
  text: EventText | undefined
): Step[] {
  if (!text) return [];
  const source = { id: event.id, ts: event.ts, piece: 0 };

  if (event.type === "turn") {
    const reaction = textOf(event.reaction) || null;

    return [{ kind: "user", turn, source, text: textOf(text.prompt), reaction }];
  }

  if (event.type === "reply")
    return [narrationOf(text), textOf(text.reply)].flatMap((said, piece) =>
      said
        ? [{ kind: "agent" as const, turn, source: { ...source, piece }, text: said }]
        : []
    );
  const failure =
    event.outcome === "ok" ? null : textOf(text.reason) || textOf(event.outcome);

  return [
    {
      kind: "call",
      turn,
      source,
      tool: textOf(event.tool),
      input: inputOf(text.input),
      failure,
    },
  ];
}

interface Span {
  at: number;
  length: number;
}

/** Where a quote stands. Without a source only in an eval or a test, whose steps come from no event. */
export type Quoted = Span & Partial<Source>;

const isMark = (char: string) => /[`*"'“”‘’]/.test(char);

/** The text without marks, case and line breaks, and where each character left of it stood. */
function plainOf(text: string): { plain: string; places: number[] } {
  const places: number[] = [];
  let plain = "";

  for (let at = 0; at < text.length; at++) {
    const small = text[at].toLowerCase();
    const char = /\s/.test(small) ? " " : small;
    const repeats = char === " " && (plain === "" || plain.endsWith(" "));
    if (isMark(char) || repeats || char.length > 1) continue;
    plain += char;
    places.push(at);
  }

  return { plain, places };
}

/** Shorter words stand in almost any session and any skill, so finding them proves nothing. */
const MIN_PROOF = 10;

export const isTooShort = (part: string) => plainOf(part).plain.trim().length < MIN_PROOF;

export function placeOf(part: string, text: string): Span | null {
  const wanted = plainOf(part).plain.trim();
  const { plain, places } = plainOf(text);
  const from = plain.indexOf(wanted);
  if (wanted === "" || from === -1) return null;
  const at = places[from];

  return { at, length: places[from + wanted.length - 1] + 1 - at };
}

/** The quoted words, read again from the event they stand in. */
export function quotedText(quoted: Quoted, text: EventText | undefined): string | null {
  const piece = text && piecesOf(text)[quoted.piece ?? 0];

  return piece?.slice(quoted.at, quoted.at + quoted.length) || null;
}
