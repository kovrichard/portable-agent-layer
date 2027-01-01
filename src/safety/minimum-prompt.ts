/**
 * The push-back a minimum run gives an agent that tries to stop before its
 * floor. No model runs here: the agent wrote the goal and bar at the start and
 * logs a round after each pass; this assembles them with a lens that rotates
 * on the rounds logged, so a push-back that demands a missing round skips none.
 */

import {
  awaitsReader,
  missedTargets,
  missedText,
  targetsPastFloor,
} from "./minimum-targets";
import {
  isOver,
  latestEndLabel,
  type MinimumRound,
  minutesLeft,
  type Run,
  untilLabel,
} from "./run-mode";

export interface Lens {
  name: string;
  text: string;
}

export const LENSES: readonly Lens[] = [
  {
    name: "recheck",
    text: "Recheck the work against the brief or reference, one bar dimension at a time. Score each one again from the work itself, not from memory of it.",
  },
  {
    name: "critic",
    text: "Hand the work to a subagent with no context of this conversation. Give it the goal and the bar only, and ask it to score each dimension and name the weakest part. Fix what it finds.",
  },
  {
    name: "skeptic",
    text: "Read the work as a hostile reviewer, reader or user would. What would they attack first? Fix that.",
  },
  {
    name: "alternative",
    text: "Sketch a genuinely different approach to the goal. Compare it with the current one against the bar, and keep the better parts of each.",
  },
  {
    name: "simplify",
    text: "Cut what does not serve the goal: sections, steps, options, code or words that the bar does not need.",
  },
  {
    name: "verify",
    text: "Pick the claim or assumption the work leans on most and verify it with a tool or a source. Correct the work if it does not hold.",
  },
  {
    name: "end-user",
    text: "Use or read the work as the person it is for, start to finish. Fix the first place they would stumble.",
  },
];

export const ROUND_COMMAND =
  'pal cli minimum round --scores "<dimension: n/10, ...>" --weakest "<the weakest part now>" --did "<what this pass changed>"';

const ONLY_THE_USER =
  "Only the user ends a minimum run early; do not ask, decide and keep going.";

export const END_WITH_REASON = 'pal cli minimum end --why "<why>"';

const HONEST_WAY_OUT = `When no pass you can do would raise a missed score, or only the user can unblock it, run \`${END_WITH_REASON}\` and say why in your summary. Never raise a score to get out.`;

export function lensFor(blocks: number): Lens {
  return LENSES[blocks % LENSES.length] as Lens;
}

function skippedRound(run: Run): boolean {
  return run.stopBlocks > 0 && roundCount(run) === (run.roundsAtLastBlock ?? 0);
}

function roundCount(run: Run): number {
  return run.rounds?.length ?? 0;
}

function lastRound(run: Run): MinimumRound | null {
  return run.rounds?.at(-1) ?? null;
}

function lastRoundLines(run: Run): string[] {
  const round = lastRound(run);
  if (!round) return ["Last round: no round logged yet."];

  return [
    `Last round scores: ${round.scores}`,
    `Weakest point: ${round.weakest}`,
    ...(round.reader ? [`A fresh reader found: ${round.reader.findings}`] : []),
  ];
}

function barLines(run: Run): string[] {
  const bar = run.bar ?? [];

  return bar.length
    ? ["Bar:", ...bar.map((b) => `  - ${b}`)]
    : ["Bar: none set; write one into your next round's scores."];
}

function header(run: Run, now: Date): string {
  if (isOver(run, now))
    return `Minimum run: the floor passed at ${untilLabel(run)}, but ${missedText(targetsPastFloor(run, now))}. Go on until every target is reached, until ${latestEndLabel(run)} at the latest.`;

  return `Minimum run: ${minutesLeft(run, now)} min left before the floor. You may not stop yet.`;
}

function footer(run: Run, now: Date): string[] {
  return [
    `When the pass is done, log it: \`${ROUND_COMMAND}\``,
    isOver(run, now) ? HONEST_WAY_OUT : ONLY_THE_USER,
  ];
}

function skippedRoundPrompt(run: Run, now: Date): string {
  return [
    header(run, now),
    "You stopped without logging a round. Do one pass on the weakest part, check it against the bar, then log it.",
    `Goal: ${run.goal ?? ""}`,
    ...footer(run, now),
  ].join("\n");
}

function passPrompt(run: Run, now: Date): string {
  const lens = lensFor(roundCount(run));

  return [
    header(run, now),
    `Goal: ${run.goal ?? ""}`,
    ...barLines(run),
    ...lastRoundLines(run),
    `Next pass, lens "${lens.name}": ${lens.text}`,
    "Then fix the weakest part you find, and score honestly: a score that only rises is not a check.",
    ...footer(run, now),
  ].join("\n");
}

const ASKED =
  "Your reply asks the user something. Questions belong in the intake, not the floor: pick the sensible default yourself, say which in the next round's --did, and keep going.";

const readerRequest = (run: Run): string =>
  `Minimum run: the floor passed at ${untilLabel(run)} and your scores say every target is reached, but nobody else has looked. Do a final check against the bar and log it with \`${ROUND_COMMAND}\`, giving the command 5 minutes: PAL has a fresh reader score the work, and its scores decide whether the run may end. Add --work "<file>" when the result is in a file git ignores or outside the repository.`;

/** The push-back for a stop before the floor, or after it while a target or a missing check keeps the run going; else null. */
export function minimumStopReason(
  run: Run,
  now: Date = new Date(),
  replyAsked = false
): string | null {
  if (awaitsReader(run, now)) return readerRequest(run);

  if (isOver(run, now) && targetsPastFloor(run, now).length === 0) return null;
  const prompt = skippedRound(run) ? skippedRoundPrompt(run, now) : passPrompt(run, now);

  return replyAsked ? `${ASKED}\n${prompt}` : prompt;
}

/** The lens the next push-back uses, or null when it is the skipped-round prompt. */
export function nextLensName(run: Run): string | null {
  return skippedRound(run) ? null : lensFor(roundCount(run)).name;
}

/** What `start` asks for: the user hears of the latest end before the run can pass its floor. */
export function firstPassRequest(run: Run): string {
  const pass =
    "Do a pass, check it against the bar, then log it with `pal cli minimum round`. Stopping before the floor is refused.";

  if (!run.latestEnd) return pass;

  return `${pass}\nBefore the first pass, write to the user in one short message, because they may still be there to object: the goal, the bar, the floor, and that the run goes on after it while a score is under its target, until ${latestEndLabel(run)} at the latest. Any message from them after the floor ends it.`;
}

function missedSentence(run: Run, opening: string): string {
  const missed = run.latestEnd ? missedTargets(run) : [];

  return missed.length ? ` ${opening}: ${missedText(missed)}.` : "";
}

export function endedLine(run: Run, early: boolean): string {
  const ended = early
    ? `Ended the minimum run before its floor at ${untilLabel(run)}.`
    : `Ended the minimum run; its floor was ${untilLabel(run)}.`;

  return `${ended}${missedSentence(run, "Targets missed")}`;
}

const SUMMARISE =
  "summarise for the user: the goal, the final scores per bar dimension, what changed across the rounds, and what is still weakest.";

export function floorReachedMessage(run: Run): string {
  const reader = lastRound(run)?.reader;

  if (reader && missedTargets(run).length === 0)
    return `Minimum run: the floor is reached, and a fresh reader's scores reach every target (${reader.scores}). Log no further round; ${SUMMARISE} Give the reader's scores next to your own.`;
  const unread = run.readerOff
    ? ` No fresh reader scored the work (${run.readerOff}), so say that the scores are your own.`
    : "";

  return `Minimum run: the floor is reached (${run.rounds?.length ?? 0} rounds logged). Do a final check against the bar, log the final round with \`${ROUND_COMMAND}\`, then ${SUMMARISE}${unread}${missedSentence(run, "It ends with a target missed, so say that too")}`;
}
