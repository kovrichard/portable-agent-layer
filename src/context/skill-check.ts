/**
 * After a skill was used: could it be followed, did it help, and what should
 * change in it. Runs detached and in shadow: every finished use becomes one
 * skill_check event, nothing is shown unasked and no skill is edited.
 */

import { type EventText, textsOf } from "../bronze/event-texts";
import { appendEvent, canAppendEvents, type LoggedEvent } from "../bronze/events";
import { logError } from "../core/log";
import { loadMachine } from "../core/machine";
import { whileAlone } from "../core/run-lock";
import { isEnabled, skillChecksPerDay } from "../core/settings";
import { inference } from "../inference/inference";
import { forgottenIds } from "../silver/forgotten";
import { runActivitySince } from "../silver/run-activity";
import { checksMade, oncePerUse, skillCheckEvents } from "../silver/skill-checks";
import { type SkillUse, skillUsesSince } from "../silver/skill-uses";
import { filesAsLoaded } from "../usage/loaded-skill";
import {
  askedToday,
  type CheckOutcome,
  type DueReason,
  dueReason,
} from "./skill-check-due";
import {
  type Evidence,
  evidenceIn,
  filesReadIn,
  isClear,
  lastSignOf,
} from "./skill-check-evidence";
import {
  type JudgedUse,
  readVerdict,
  SKILL_CHECK_PROMPT_VERSION,
  type SkillUseTold,
  type SkillVerdict,
  skillCheckRequest,
} from "./skill-check-prompt";
import { type Step, stepsOf, textOf } from "./skill-check-steps";
import { type Stretch, stretchOf, turnLimit } from "./skill-check-stretch";

const DAY_MS = 86_400_000;
const LOOK_BACK_DAYS = 7;
const EVIDENCE_KEPT = 10;
const TEXT_TYPES = ["turn", "reply", "tool_call"] as const;

const isLoad = (use: SkillUse) => use.via === "tool" || use.hash !== null;

function mainConversations(since: Date): Map<string | null, LoggedEvent[]> {
  const said = runActivitySince(since)
    .filter((e) => !e.agentId && TEXT_TYPES.some((type) => type === e.type))
    .sort((a, b) => a.ts.localeCompare(b.ts));

  return Map.groupBy(said, (e) => e.session);
}

/** This machine's finished uses no check covers yet; the text of another machine's stays there. */
function finishedUses(now: Date): Stretch[] {
  const since = new Date(now.getTime() - LOOK_BACK_DAYS * DAY_MS);
  const uses = skillUsesSince(since).filter((use) => use.session && !use.agentId);
  const covered = new Set(skillCheckEvents().map((check) => check.use));
  const machine = loadMachine().id;
  const open = uses.filter(
    (use) => use.hash && use.machine === machine && !covered.has(use.id)
  );
  if (open.length === 0) return [];
  const sessions = mainConversations(since);
  const loads = new Map(uses.filter(isLoad).map((use) => [use.id, use.skill]));

  return open.flatMap(
    (use) => stretchOf(use, sessions.get(use.session) ?? [], loads, now) ?? []
  );
}

interface ReadUse extends SkillUseTold {
  lastSign: number;
}

const namesIn = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(textOf) : [];

function readUse(
  { use, request, events, together }: Stretch,
  texts: Map<string, EventText>,
  turns: number
): ReadUse | null {
  const loaded = texts.get(use.id);
  const skillText = textOf(loaded?.skillText);
  if (!skillText) return null;
  const all = events.flatMap(({ event, turn }) =>
    stepsOf(event, turn, texts.get(event.id))
  );
  const steps = all.filter((step) => step.turn <= turns);
  const otherFiles = namesIn(loaded?.skillFiles);
  const opened = filesReadIn(use.skill, otherFiles, steps);

  return {
    skill: use.skill,
    skillText,
    request: textOf(texts.get(request?.id ?? "")?.prompt),
    requestSource: request ? { id: request.id, ts: request.ts, piece: 0 } : undefined,
    steps,
    evidence: evidenceIn(skillText, steps),
    lastSign: lastSignOf(use.skill, skillText, all),
    session: use.session ?? undefined,
    together,
    otherFiles,
    filesRead: filesAsLoaded(textOf(loaded?.skillDir), use.hash, opened),
  };
}

interface Answer {
  outcome: CheckOutcome;
  kept?: JudgedUse;
  /** A refused answer keeps its words for whoever audits it, and none of its verdict. */
  refused?: { why: string; said: SkillVerdict | null };
  model?: string;
  costUsd?: number;
}

async function ask(use: ReadUse, infer: typeof inference): Promise<Answer> {
  const result = await infer(skillCheckRequest(use));
  const paid = { model: result.model, costUsd: result.usage?.costUsd };

  if (!result.success || !result.output) return { outcome: "failed", ...paid };
  const read = readVerdict(result.output, use);

  return "kept" in read
    ? { outcome: "judged", kept: read.kept, ...paid }
    : { outcome: "refused", refused: { why: read.refused, said: read.said }, ...paid };
}

/** A call that blew up was still made, so it is recorded like one that failed. */
async function askOnce(use: ReadUse, infer: typeof inference): Promise<Answer> {
  try {
    return await ask(use, infer);
  } catch (err) {
    logError("skill-check:ask", err);

    return { outcome: "failed" };
  }
}

const countsOf = (evidence: Evidence) =>
  Object.fromEntries(
    Object.entries(evidence).map(([kind, found]) => [kind, found.length])
  );

/** The skill's own words as they are; what was said or done only by the event it stands in. */
const placesOf = (evidence: Evidence) =>
  Object.fromEntries(
    Object.entries(evidence).map(([kind, found]: [string, (string | Step)[]]) => [
      kind,
      found
        .slice(0, EVIDENCE_KEPT)
        .map((one) => (typeof one === "string" ? one : one.source?.id)),
    ])
  );

/** Every event the model was shown: its own words may repeat any of them. */
const shownTo = ({ requestSource, steps }: ReadUse) => [
  ...new Set(
    [requestSource, ...steps.map((step) => step.source)].flatMap((s) => s?.id ?? [])
  ),
];

interface Checked {
  stretch: Stretch;
  turns: number;
  read: ReadUse | null;
  due: DueReason | null;
  answer: Answer;
}

/** A refused quote is kept only when it stands in no event: then it is no copy of one. */
function textsToKeep(read: ReadUse | null, { kept, refused }: Answer) {
  const { why, said } = refused ?? {};

  return {
    evidence: read && placesOf(read.evidence),
    ...(read && (kept || refused) && { shown: shownTo(read) }),
    ...(kept && { step: kept.step, quoted: kept.quoted, suggestion: kept.suggestion }),
    ...(said && {
      said: { ...said, quote: why === "quote" ? said.quote : undefined },
    }),
    ...(why && { refused: why }),
  };
}

function record({ stretch, turns, read, due, answer }: Checked): void {
  const { use, ended } = stretch;
  const { outcome, kept, model, costUsd } = answer;
  const recorded = appendEvent(
    "skill_check",
    {
      skill: use.skill,
      use: use.id,
      hash: use.hash,
      turns,
      lastSign: read?.lastSign ?? null,
      ended,
      evidence: read && countsOf(read.evidence),
      due,
      outcome,
      followed: kept?.followed ?? null,
      useful: kept?.useful ?? null,
      cause: kept?.cause ?? null,
      suggested: Boolean(kept?.suggestion),
      promptVersion: model ? SKILL_CHECK_PROMPT_VERSION : null,
      model: model ?? null,
      costUsd: costUsd ?? null,
    },
    { session: use.session, content: textsToKeep(read, answer) }
  );
  if (!recorded) throw new Error("the sweep stops: a check nobody counts has no limit");
}

interface Sweep {
  texts: Map<string, EventText>;
  infer: typeof inference;
  now: Date;
}

/** Reads the checks again each time: the one before may decide whether this one is due. */
async function checkUse(stretch: Stretch, { texts, infer, now }: Sweep): Promise<void> {
  const { use } = stretch;
  const made = checksMade();
  if (made.some((check) => check.use === use.id)) return;
  const own = oncePerUse(made).filter((check) => check.skill === use.skill);
  const signs = own.flatMap((c) => (typeof c.lastSign === "number" ? [c.lastSign] : []));
  const followed = stretch.events.at(-1)?.turn ?? 0;
  const turns = Math.min(followed, turnLimit(signs));
  const read = stretch.worked ? readUse(stretch, texts, turns) : null;
  const due = read && dueReason(own, use.hash, isClear(read.evidence));
  const unasked = (outcome: CheckOutcome) =>
    record({ stretch, turns, read, due, answer: { outcome } });

  if (!stretch.worked) return unasked("no-work");

  if (!read) return unasked("forgotten");

  if (!due) return unasked("not-due");

  if (askedToday(made, now) >= skillChecksPerDay()) return unasked("over-limit");
  record({ stretch, turns, read, due, answer: await askOnce(read, infer) });
}

async function sweep(infer: typeof inference, now: Date, renew: () => void) {
  const stretches = finishedUses(now);
  if (stretches.length === 0) return;
  const forgotten = forgottenIds();
  const wanted = stretches
    .flatMap(({ use, request, events }) => [use, request, ...events.map((e) => e.event)])
    .filter((event) => event !== null);
  const texts = textsOf(
    wanted.filter((event) => !forgotten.has(event.id)),
    TEXT_TYPES
  );

  for (const stretch of stretches) {
    renew();
    await checkUse(stretch, { texts, infer, now });
  }
}

/** Looks at every use that finished since the last sweep, one after the other and in one process at a time. */
export async function checkSkillUses(
  infer: typeof inference = inference,
  now: Date = new Date()
): Promise<void> {
  if (!isEnabled("skillChecks") || !canAppendEvents()) return;
  await whileAlone("skill-check.lock", (renew) => sweep(infer, now, renew));
}
