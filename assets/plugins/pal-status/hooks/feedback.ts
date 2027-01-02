import type { EngineInterface } from "claude-code";
import { atom, read, update } from "claude-code";

import type { Feedback, Given } from "../types";

export const PANE = "pal-feedback";
export const COMMAND = "pal-questions";

const UNDO_MS = 10_000;
const TYPED = new Set(["composer", "bridge", "sdk"]);
const NUMBERED_CHOICE = /^\W*(?:option\s+)?[0-3]\W/im;
const ASKS = /\?|\b(?:pick|choose|select|reply with)\b/i;
const NOTHING: Feedback = {
  question: null,
  open: [],
  given: null,
  isDigitTaken: false,
};

const feedback = atom({ plugin: "pal-status", key: "feedback" } as const, NOTHING);

export async function feedbackNow($: EngineInterface): Promise<Feedback> {
  return read($, feedback);
}

/** Only a question the user could see counts as passed over. */
export const row = { isDrawn: false };

/** What `pal` said before an answer was saved is out of date after it. */
const saves = { count: 0 };

async function palFeedback($: EngineInterface, args: string[]): Promise<string | null> {
  try {
    const run = await $.process.run(["pal", "cli", "feedback", ...args]);

    return run.exitCode === 0 ? run.stdout : null;
  } catch {
    return null;
  }
}

function asked(text: string | null): Pick<Feedback, "question" | "open"> {
  try {
    const { question, open } = JSON.parse(text ?? "") as Feedback;

    return { question: question ?? null, open: Array.isArray(open) ? open : [] };
  } catch {
    return { question: null, open: [] };
  }
}

/** `isPassed` when the user just sent a message past the question on show. */
export async function loadFeedback($: EngineInterface, isPassed = false) {
  const { count } = saves;
  const { question } = await read($, feedback);
  const shown = question ? ["--shown", question.id] : [];
  const passed = question && isPassed ? ["--passed"] : [];
  const next = asked(await palFeedback($, ["now", ...shown, ...passed]));

  if (count === saves.count) await update($, feedback, (now) => ({ ...now, ...next }));
}

/** Saves a click nobody took back; `at` names the click a timer was set for. */
export async function saveGiven($: EngineInterface, at?: number): Promise<void> {
  const { given } = await read($, feedback);
  if (!given || (at !== undefined && given.at !== at)) return;

  saves.count += 1;
  await update($, feedback, (now) => ({
    ...now,
    given: null,
    question: now.question?.id === given.id ? null : now.question,
    open: now.open.filter(({ id }) => id !== given.id),
  }));
  const { id, answer, from } = given;
  const saved = await palFeedback($, ["answer", id, answer, "--from", from]);
  saves.count += 1;

  if (saved === null)
    $.ui.toast("PAL could not save that answer; /pal-questions shows what is open");
}

/** A new click on the same question replaces the one that still waits. */
export async function give($: EngineInterface, id: string, answer: Given) {
  const before = await read($, feedback);

  if (before.given?.id !== id) await saveGiven($);
  const at = await $.clock.now();
  const from = before.question?.id === id ? ("row" as const) : ("panel" as const);
  await update($, feedback, (now) => ({ ...now, given: { id, answer, from, at } }));
  await $.ui.close({ id: PANE });
  $.clock.after(UNDO_MS, () => saveGiven($, at));
}

export async function undo($: EngineInterface): Promise<void> {
  await update($, feedback, (now) => ({ ...now, given: null }));
}

export async function openPane($: EngineInterface): Promise<void> {
  await $.ui.open({ id: PANE, title: "PAL asks" });
}

export async function onMessage($: EngineInterface, origin: string): Promise<void> {
  const { question, given } = await read($, feedback);

  if (given) await saveGiven($);
  else if (question && row.isDrawn && TYPED.has(origin)) void loadFeedback($, true);
}

/** A digit typed at a reply that offers numbered choices is for the agent, not for PAL. */
export async function onReply($: EngineInterface, reply: string): Promise<void> {
  const isDigitTaken = ASKS.test(reply) && NUMBERED_CHOICE.test(reply);
  await update($, feedback, (now) => ({ ...now, isDigitTaken }));
  void loadFeedback($);
}
