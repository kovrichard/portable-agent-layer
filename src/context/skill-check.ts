/**
 * After a skill was used: could it be followed, did it help, and what should
 * change in it. Runs detached and in shadow: every finished use becomes one
 * skill_check event, nothing is shown unasked and no skill is edited.
 */

import { type EventText, textsOf } from "../bronze/event-texts";
import { appendEvent, type LoggedEvent } from "../bronze/events";
import { loadMachine } from "../core/machine";
import { isEnabled, skillChecksPerDay } from "../core/settings";
import { inference } from "../inference/inference";
import { forgottenIds } from "../silver/forgotten";
import { runActivitySince } from "../silver/run-activity";
import { skillCheckEvents } from "../silver/skill-checks";
import { type SkillUse, skillUsesSince } from "../silver/skill-uses";
import {
  askedToday,
  type CheckOutcome,
  type DueReason,
  dueReason,
} from "./skill-check-due";
import {
  type Evidence,
  evidenceIn,
  isClear,
  lastSignOf,
  type Step,
} from "./skill-check-evidence";
import {
  readVerdict,
  SKILL_CHECK_PROMPT_VERSION,
  type SkillUseTold,
  type SkillVerdict,
  skillCheckRequest,
} from "./skill-check-prompt";
import {
  type PlacedEvent,
  type Stretch,
  stretchOf,
  turnLimit,
} from "./skill-check-stretch";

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
  const loads = new Set(uses.filter(isLoad).map((use) => use.id));

  return open.flatMap(
    (use) => stretchOf(use, sessions.get(use.session) ?? [], loads, now) ?? []
  );
}

const textOf = (value: unknown) => (typeof value === "string" ? value : "");

function inputOf(input: unknown): string {
  const command = (input as { command?: unknown } | null)?.command;

  return typeof command === "string" ? command : JSON.stringify(input ?? {});
}

function saidIn(text: EventText): string[] {
  const narration = Array.isArray(text.narration) ? text.narration.map(textOf) : [];

  return [narration.join("\n"), textOf(text.reply)].filter(Boolean);
}

function stepsOf({ event, turn }: PlacedEvent, text: EventText | undefined): Step[] {
  if (!text) return [];

  if (event.type === "turn")
    return [
      {
        kind: "user",
        turn,
        text: textOf(text.prompt),
        reaction: textOf(event.reaction) || null,
      },
    ];

  if (event.type === "reply")
    return saidIn(text).map((said) => ({ kind: "agent", turn, text: said }));

  return [
    {
      kind: "call",
      turn,
      tool: textOf(event.tool),
      input: inputOf(text.input),
      failure:
        event.outcome === "ok" ? null : textOf(text.reason) || textOf(event.outcome),
    },
  ];
}

interface ReadUse extends SkillUseTold {
  lastSign: number;
}

function readUse(
  { use, request, events }: Stretch,
  texts: Map<string, EventText>,
  turns: number
): ReadUse | null {
  const skillText = textOf(texts.get(use.id)?.skillText);
  if (!skillText) return null;
  const all = events.flatMap((placed) => stepsOf(placed, texts.get(placed.event.id)));
  const steps = all.filter((step) => step.turn <= turns);

  return {
    skill: use.skill,
    skillText,
    request: textOf(texts.get(request?.id ?? "")?.prompt),
    steps,
    evidence: evidenceIn(skillText, steps),
    lastSign: lastSignOf(use.skill, skillText, all),
    session: use.session ?? undefined,
  };
}

interface Answer {
  outcome: CheckOutcome;
  said?: SkillVerdict | null;
  refused?: string;
  model?: string;
  costUsd?: number;
}

async function ask(use: ReadUse, infer: typeof inference): Promise<Answer> {
  const result = await infer(skillCheckRequest(use));
  const paid = { model: result.model, costUsd: result.usage?.costUsd };

  if (!result.success || !result.output) return { outcome: "failed", ...paid };
  const read = readVerdict(result.output, use);

  return "kept" in read
    ? { outcome: "judged", said: read.kept, ...paid }
    : { outcome: "refused", said: read.said, refused: read.refused, ...paid };
}

const countsOf = (evidence: Evidence) =>
  Object.fromEntries(
    Object.entries(evidence).map(([kind, found]) => [kind, found.length])
  );

const firstOf = (evidence: Evidence) =>
  Object.fromEntries(
    Object.entries(evidence).map(([kind, found]) => [kind, found.slice(0, EVIDENCE_KEPT)])
  );

interface Checked {
  stretch: Stretch;
  turns: number;
  read: ReadUse | null;
  due: DueReason | null;
  answer: Answer;
}

/** A refused answer keeps its words for whoever audits it, and none of its verdict. */
function record({ stretch, turns, read, due, answer }: Checked): void {
  const { use, ended } = stretch;
  const { outcome, said, refused, model, costUsd } = answer;
  const kept = outcome === "judged" ? said : null;
  appendEvent(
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
    {
      session: use.session,
      content: {
        evidence: read && firstOf(read.evidence),
        ...(said && { step: said.step, quote: said.quote, suggestion: said.suggestion }),
        ...(refused && { refused }),
      },
    }
  );
}

async function checkUse(
  stretch: Stretch,
  texts: Map<string, EventText>,
  infer: typeof inference,
  now: Date
): Promise<void> {
  const { use } = stretch;
  const checks = skillCheckEvents();
  if (checks.some((check) => check.use === use.id)) return;
  const own = checks.filter((check) => check.skill === use.skill);
  const signs = own.flatMap((c) => (typeof c.lastSign === "number" ? [c.lastSign] : []));
  const followed = stretch.events.at(-1)?.turn ?? 0;
  const turns = Math.min(followed, turnLimit(signs));
  const read = readUse(stretch, texts, turns);
  const due = read && dueReason(own, use.hash, isClear(read.evidence));
  const unasked = (outcome: CheckOutcome) =>
    record({ stretch, turns, read, due, answer: { outcome } });

  if (!read) return unasked("forgotten");

  if (!due) return unasked("not-due");

  if (askedToday(checks, now) >= skillChecksPerDay()) return unasked("over-limit");
  record({ stretch, turns, read, due, answer: await ask(read, infer) });
}

/** Looks at every use that finished since the last sweep, one after the other. */
export async function checkSkillUses(
  infer: typeof inference = inference,
  now: Date = new Date()
): Promise<void> {
  if (!isEnabled("skillChecks")) return;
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

  for (const stretch of stretches) await checkUse(stretch, texts, infer, now);
}
