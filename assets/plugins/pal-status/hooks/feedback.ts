import type { EngineInterface } from "claude-code";
import { atom, read, update } from "claude-code";

import type { Feedback, Given } from "../types";

export const PANE = "pal-feedback";
export const COMMAND = "pal-questions";

const UNDO_MS = 10_000;
const TYPED = new Set(["composer", "bridge", "sdk", "unclassified"]);
const NOTHING: Feedback = { question: null, open: [], given: null };

const feedback = atom({ plugin: "pal-status", key: "feedback" } as const, NOTHING);

export async function feedbackNow($: EngineInterface): Promise<Feedback> {
  return read($, feedback);
}

/** Only a question the user could see counts as passed over. */
export const row = { isDrawn: false };

async function palFeedback($: EngineInterface, args: string[]): Promise<string> {
  try {
    const run = await $.process.run(["pal", "cli", "feedback", ...args]);

    return run.exitCode === 0 ? run.stdout : "";
  } catch {
    return "";
  }
}

function asked(text: string): Pick<Feedback, "question" | "open"> {
  try {
    const { question, open } = JSON.parse(text) as Feedback;

    return { question: question ?? null, open: Array.isArray(open) ? open : [] };
  } catch {
    return { question: null, open: [] };
  }
}

/** `passed` is the question the user just sent a message past. */
export async function loadFeedback($: EngineInterface, passed?: string) {
  const args = passed ? ["now", "--past", passed] : ["now"];
  const next = asked(await palFeedback($, args));
  await update($, feedback, (now) => ({ ...now, ...next }));
}

/** Saves a click nobody took back; `at` names the click a timer was set for. */
export async function saveGiven($: EngineInterface, at?: number): Promise<void> {
  const { given } = await read($, feedback);
  if (!given || (at !== undefined && given.at !== at)) return;

  await update($, feedback, (now) => ({
    given: null,
    question: now.question?.id === given.id ? null : now.question,
    open: now.open.filter(({ id }) => id !== given.id),
  }));
  await palFeedback($, ["answer", given.id, given.answer, "--row"]);
}

export async function give($: EngineInterface, id: string, answer: Given) {
  await saveGiven($);
  const at = await $.clock.now();
  await update($, feedback, (now) => ({ ...now, given: { id, answer, at } }));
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
  if (!TYPED.has(origin)) return;
  const { question, given } = await read($, feedback);

  if (given) await saveGiven($);
  else if (question && row.isDrawn) void loadFeedback($, question.id);
}
