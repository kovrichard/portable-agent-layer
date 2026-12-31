/**
 * Builds the advisor eval's private test set from the user's Claude Code
 * transcripts. Never commit what it writes.
 *   bun eval/advisor/build-set.ts scan             count the call points, free
 *   bun eval/advisor/build-set.ts label <n>        label up to n more candidates
 *   bun eval/advisor/build-set.ts freeze           pick 10 per phase and freeze
 * Excludes the session that runs it and any id in EXCLUDED_SESSIONS (comma list).
 */

import { existsSync, readdirSync } from "node:fs";
import { appendFile, mkdir } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { fitHistory } from "../../src/advisor/history";
import { storeDir } from "../../src/bronze/bronze";
import { transcriptLines } from "../../src/bronze/transcript-lines";
import { paths, platform } from "../../src/core/paths";
import { inference } from "../../src/inference/inference";
import { claudeSessionId } from "../../src/targets/claude/session-transcript";
import { advisorCallIds, callPoints } from "./call-points";
import { type Labels, labelRequest, PHASES } from "./labels";

const SEED = 20261219;
// 2026-12-19: only 72 native calls in 20 sessions exist; 2 per session left 36 candidates for 30 slots
const PER_SESSION = 3;
const PER_PHASE = 10;
const MIN_SESSIONS = 15;
const CONCURRENCY = 4;

const setDir = () => resolve(paths.adaptation(), "test-sets", "advisor");
const candidatesFile = () => resolve(setDir(), "candidates.jsonl");
const frozenFile = () => resolve(setDir(), "test-set.jsonl");

interface Candidate {
  sessionId: string;
  path: string;
  callId: string;
}

type Labelled = Candidate &
  Labels & { model?: string; costUsd?: number; labelledAt: string };

function excluded(): Set<string> {
  const listed = (process.env.EXCLUDED_SESSIONS ?? "").split(",").filter(Boolean);

  return new Set([...listed, claudeSessionId() ?? ""].filter(Boolean));
}

function filesUnder(dir: string, suffix: string): string[] {
  if (!existsSync(dir)) return [];

  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(suffix) && !name.includes("subagents"))
    .map((name) => resolve(dir, name));
}

/** Each session once: the live transcript when Claude Code still has it, else PAL's copy. */
function transcripts(): Map<string, string> {
  const live = readdirSync(resolve(platform.claudeDir(), "projects")).flatMap((project) =>
    filesUnder(resolve(platform.claudeDir(), "projects", project), ".jsonl").filter(
      (file) => resolve(file, "..", "..") === resolve(platform.claudeDir(), "projects")
    )
  );
  const copies = filesUnder(storeDir("transcripts"), ".jsonl.gz");
  const byId = new Map<string, string>();
  for (const file of copies) byId.set(basename(file, ".jsonl.gz"), file);
  for (const file of live) byId.set(basename(file, ".jsonl"), file);
  for (const id of excluded()) byId.delete(id);

  return byId;
}

async function callIdsIn(path: string): Promise<string[]> {
  const ids = new Set<string>();
  for await (const { text } of transcriptLines(path)) {
    if (!text.includes('"advisor"')) continue;
    for (const id of advisorCallIds(text)) ids.add(id);
  }

  return [...ids];
}

function seeded(seed: number): () => number {
  let state = seed;

  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }

  return copy;
}

/** Up to PER_SESSION calls per session, in one seeded order. */
async function candidatePool(): Promise<Candidate[]> {
  const random = seeded(SEED);
  const pool: Candidate[] = [];
  const sessions = [...transcripts()].sort(([a], [b]) => a.localeCompare(b));

  for (const [sessionId, path] of sessions) {
    const ids = await callIdsIn(path);
    const picked = shuffled(ids, random).slice(0, PER_SESSION);
    pool.push(...picked.map((callId) => ({ sessionId, path, callId })));
  }

  return shuffled(pool, random);
}

async function readJsonl<T>(file: string): Promise<T[]> {
  if (!existsSync(file)) return [];
  const text = (await Bun.file(file).text()).trim();

  return text ? text.split("\n").map((line) => JSON.parse(line) as T) : [];
}

async function label(candidate: Candidate): Promise<Labelled | null> {
  const point = (await callPoints(candidate.path)).find(
    (p) => p.callId === candidate.callId
  );
  if (!point) return null;
  const result = await inference(labelRequest(point.before, point.after));
  if (!result.success || !result.output) {
    console.error(`${candidate.callId}: ${result.error ?? "no reply"}`);
    return null;
  }

  return {
    ...candidate,
    ...(JSON.parse(result.output) as Labels),
    model: result.model,
    costUsd: result.usage?.costUsd,
    labelledAt: new Date().toISOString(),
  };
}

async function scan(): Promise<void> {
  const pool = await candidatePool();
  const sessions = new Set(pool.map((c) => c.sessionId));
  console.log(
    `${pool.length} candidates (≤${PER_SESSION} per session) in ${sessions.size} sessions`
  );
}

async function labelMore(count: number): Promise<void> {
  await mkdir(setDir(), { recursive: true });
  const done = new Set(
    (await readJsonl<Labelled>(candidatesFile())).map((c) => c.callId)
  );
  const next = (await candidatePool()).filter((c) => !done.has(c.callId)).slice(0, count);

  for (let i = 0; i < next.length; i += CONCURRENCY) {
    const labelled = await Promise.all(next.slice(i, i + CONCURRENCY).map(label));
    for (const record of labelled.filter((r) => r !== null)) {
      await appendFile(candidatesFile(), `${JSON.stringify(record)}\n`);
      console.log(`${record.sessionId.slice(0, 8)} ${record.phase}`);
    }
  }
  await tally();
}

async function tally(): Promise<void> {
  const labelled = await readJsonl<Labelled>(candidatesFile());
  const counts = Object.groupBy(labelled, (c) => c.phase);
  const shown = Object.entries(counts).map(([phase, list]) => `${phase} ${list?.length}`);
  console.log(`labelled ${labelled.length}: ${shown.join(", ")}`);
}

/** In pool order, the first `quotas[i]` of each phase; refuses when a phase falls short. */
async function freeze(quotas: number[]): Promise<void> {
  const labelled = await readJsonl<Labelled>(candidatesFile());
  const order = new Map((await candidatePool()).map((c, i) => [c.callId, i]));
  const inOrder = labelled
    .filter((c) => order.has(c.callId))
    .sort((a, b) => (order.get(a.callId) ?? 0) - (order.get(b.callId) ?? 0));
  const picked = PHASES.flatMap((phase, i) =>
    inOrder.filter((c) => c.phase === phase).slice(0, quotas[i])
  );
  const wanted = quotas.reduce((sum, n) => sum + n, 0);
  const sessions = new Set(picked.map((c) => c.sessionId)).size;
  if (picked.length < wanted || sessions < MIN_SESSIONS) {
    console.error(`short: ${picked.length} points in ${sessions} sessions; label more`);
    process.exit(1);
  }
  if (existsSync(frozenFile())) {
    console.error(`${frozenFile()} exists: the set is frozen`);
    process.exit(1);
  }

  const records = await Promise.all(
    picked.map(async (c) => {
      const point = (await callPoints(c.path)).find((p) => p.callId === c.callId);

      return { ...c, history: fitHistory(point?.before ?? []) };
    })
  );
  await Bun.write(frozenFile(), `${records.map((r) => JSON.stringify(r)).join("\n")}\n`);
  console.log(`froze ${records.length} points from ${sessions} sessions`);
}

const [stage, arg, ...rest] = process.argv.slice(2);
if (stage === "scan") await scan();
else if (stage === "label") await labelMore(Number(arg ?? 8));
else if (stage === "freeze")
  await freeze(arg ? [arg, ...rest].map(Number) : PHASES.map(() => PER_PHASE));
else console.error("stages: scan | label <n> | freeze [start stuck done]");
