/**
 * Stop handler: what a session leaves for whoever picks its work up next. A
 * session that wrote no note of its own gets a line copied from its replies, and
 * its project gets a line of history. No model is asked.
 */

import { extractContent, type Message } from "../../bronze/transcript";
import { closingLineOf } from "../../core/closing-line";
import { logError } from "../../core/log";
import { sessionDir } from "../../core/session-dir";
import { identity } from "../../core/settings";
import { progressSession } from "../../progress/progress-session";
import { recordWhereSessionStopped } from "../../progress/progress-tree-session-end";
import { sessionNodeTitle } from "../../progress/progress-tree-session-node";
import { appendProjectHistory, readProjectHistory } from "../../progress/work-tracking";

const FEWEST_MESSAGES = 6;
const FEWEST_FROM_USER = 3;
const FEWEST_CHARACTERS = 2000;
const LONGEST_LINE = 240;

const SENTENCES = /^.*[.!?](?=\s)/su;
/** A mode header, a rule, a table's edge, a code fence. */
const DRAWN = /^[^\p{L}\p{N}\s]{3,}/u;
const MARKUP = /^(?:#+|[-*+>]|\d+[.)])\s+|\*\*/g;

function textsOf(messages: Message[], role: string): string[] {
  return messages
    .filter((message) => message.role === role)
    .map(extractContent)
    .filter((text) => text.trim());
}

/** Messages come from the transcript's end, so a long session is never short here. */
function isShort(messages: Message[]): boolean {
  return (
    messages.length < FEWEST_MESSAGES ||
    textsOf(messages, "user").length < FEWEST_FROM_USER ||
    JSON.stringify(messages).length < FEWEST_CHARACTERS
  );
}

/** Cut after a sentence when that keeps most of the room, else after a word. */
function shortened(text: string): string {
  if (text.length <= LONGEST_LINE) return text;
  const start = text.slice(0, LONGEST_LINE);
  const sentences = SENTENCES.exec(start)?.[0] ?? "";
  if (sentences.length > LONGEST_LINE / 2) return sentences;

  return `${start.slice(0, start.lastIndexOf(" "))}…`;
}

function startOf(reply: string): string {
  return reply
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !DRAWN.test(line))
    .map((line) => line.replace(MARKUP, ""))
    .join(" ");
}

function lineToLeave(replies: string[], assistant: string): string {
  const closing = replies
    .toReversed()
    .map((reply) => closingLineOf(reply, assistant))
    .find((line) => line !== null);

  return shortened(closing ?? startOf(replies.at(-1) ?? ""));
}

/** A session is one line a day, which is what the readers count and date it by. */
function recordInHistory(session: string | undefined): void {
  const cwd = sessionDir();
  const date = new Date().toISOString().slice(0, 10);
  const isRecorded = readProjectHistory(cwd, Number.POSITIVE_INFINITY).some(
    (entry) => entry.session === session && entry.date === date
  );
  if (!session || isRecorded) return;
  appendProjectHistory(cwd, { date, title: sessionNodeTitle(session), session });
}

export function noteSessionEnd(messages: Message[], session?: string): void {
  if (isShort(messages)) return;

  try {
    recordWhereSessionStopped(
      sessionDir(),
      progressSession(session),
      lineToLeave(textsOf(messages, "assistant"), identity().ai.name)
    );
    recordInHistory(session);
  } catch (err) {
    logError("session-note", err);
  }
}
