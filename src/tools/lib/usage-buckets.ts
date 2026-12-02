/**
 * What has been spent: the buckets every usage report fills, where Claude
 * Code keeps its transcripts, and PAL's inference log.
 */

import { type Dirent, existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import type { LoggedEvent } from "../../bronze/events";
import { costOfUsage } from "../../inference/models";

export interface Bucket {
  input: number;
  output: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
  cost: number;
  calls: number;
  unpriced: number;
}

export interface TimeBuckets {
  today: Bucket;
  week: Bucket;
  month: Bucket;
  total: Bucket;
}

/** The tokens of one call, before they are priced. */
export interface Tokens {
  input: number;
  output: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
}

export interface Horizons {
  todayPrefix: string;
  weekAgo: string;
  monthAgo: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function emptyBucket(): Bucket {
  return {
    input: 0,
    output: 0,
    cacheWrite5m: 0,
    cacheWrite1h: 0,
    cacheRead: 0,
    cost: 0,
    calls: 0,
    unpriced: 0,
  };
}

export function emptyTimeBuckets(): TimeBuckets {
  return {
    today: emptyBucket(),
    week: emptyBucket(),
    month: emptyBucket(),
    total: emptyBucket(),
  };
}

/**
 * The cutoffs, as strings, because an ISO timestamp sorts lexically and
 * comparing strings avoids parsing a Date per transcript line.
 */
export function horizonsFrom(now: Date): Horizons {
  return {
    todayPrefix: now.toISOString().slice(0, 10),
    weekAgo: new Date(now.getTime() - 7 * DAY_MS).toISOString(),
    monthAgo: new Date(now.getTime() - 30 * DAY_MS).toISOString(),
  };
}

/** A null cost is a call the agent does not bill per token; its tokens still count. */
function addCall(bucket: Bucket, tokens: Tokens, cost: number | null, calls = 1): void {
  bucket.input += tokens.input;
  bucket.output += tokens.output;
  bucket.cacheWrite5m += tokens.cacheWrite5m;
  bucket.cacheWrite1h += tokens.cacheWrite1h;
  bucket.cacheRead += tokens.cacheRead;
  bucket.cost += cost ?? 0;
  bucket.calls += calls;

  if (cost === null) bucket.unpriced += calls;
}

export function addToBucket(
  bucket: Bucket,
  model: string,
  tokens: Tokens,
  ts: string
): void {
  addCall(bucket, tokens, costOfUsage(model, tokens, ts));
}

/**
 * The windows nest: everything in today is also in the week, the month and the
 * total, so a call is added to every window it falls inside rather than to one.
 */
function addToWindows(
  buckets: TimeBuckets,
  ts: string,
  horizons: Horizons,
  add: (bucket: Bucket) => void
): void {
  add(buckets.total);

  if (ts >= horizons.monthAgo) add(buckets.month);

  if (ts >= horizons.weekAgo) add(buckets.week);

  if (ts.startsWith(horizons.todayPrefix)) add(buckets.today);
}

export function addToTimeBuckets(
  buckets: TimeBuckets,
  ts: string,
  model: string,
  tokens: Tokens,
  horizons: Horizons
): void {
  addToWindows(buckets, ts, horizons, (bucket) => addToBucket(bucket, model, tokens, ts));
}

export function totalTokens(bucket: Bucket): number {
  return (
    bucket.input +
    bucket.output +
    bucket.cacheWrite5m +
    bucket.cacheWrite1h +
    bucket.cacheRead
  );
}

export interface AgentUsage {
  buckets: TimeBuckets;
  byModel: Record<string, Bucket>;
  byProject: Record<string, TimeBuckets>;
}

export function emptyAgentUsage(): AgentUsage {
  return { buckets: emptyTimeBuckets(), byModel: {}, byProject: {} };
}

/** One or more model calls of a session, as every agent's reader hands them over. */
interface UsageCall {
  ts: string;
  model: string;
  project: string;
  tokens: Tokens;
  cost: number | null;
  calls?: number;
}

export interface UsageTally {
  usage: AgentUsage;
  record: (call: UsageCall) => void;
}

export function usageTally(projectFilter?: string, now: Date = new Date()): UsageTally {
  const horizons = horizonsFrom(now);
  const usage = emptyAgentUsage();
  const record = (call: UsageCall) => {
    if (typeof projectFilter === "string" && !call.project.includes(projectFilter))
      return;
    const add = (bucket: Bucket) => addCall(bucket, call.tokens, call.cost, call.calls);
    addToWindows(usage.buckets, call.ts, horizons, add);
    usage.byModel[call.model] ??= emptyBucket();
    add(usage.byModel[call.model]);
    usage.byProject[call.project] ??= emptyTimeBuckets();
    addToWindows(usage.byProject[call.project], call.ts, horizons, add);
  };

  return { usage, record };
}

/**
 * Every transcript under a project directory, including the ones a subagent
 * wrote — those sit one level down and are billed to the same project, so
 * missing them undercounts every session that spawned one.
 */
function entriesOf(dir: string): Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function transcriptsIn(projPath: string, extension = ".jsonl"): string[] {
  const files: string[] = [];

  for (const entry of entriesOf(projPath)) {
    if (entry.isFile() && entry.name.endsWith(extension)) {
      files.push(resolve(projPath, entry.name));
      continue;
    }

    if (!entry.isDirectory()) continue;
    const subagentsDir = resolve(projPath, entry.name, "subagents");

    try {
      for (const sub of readdirSync(subagentsDir)) {
        if (sub.endsWith(extension)) files.push(resolve(subagentsDir, sub));
      }
    } catch {
      /* no subagents dir */
    }
  }

  return files;
}

export function claudeTranscripts(projectsDir: string): string[] {
  if (!existsSync(projectsDir)) return [];

  return readdirSync(projectsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => transcriptsIn(resolve(projectsDir, entry.name)));
}

export interface PalInferenceUsage {
  buckets: TimeBuckets;
  byModel: Record<string, TimeBuckets>;
  byCaller: Record<string, Bucket>;
}

const countOf = (value: unknown) => (typeof value === "number" ? value : null);

/** A call whose input or output went unreported has no tokens to count. */
function inferenceTokens(call: LoggedEvent): Tokens | null {
  const input = countOf(call.inputTokens);
  const output = countOf(call.outputTokens);
  if (input === null || output === null) return null;

  return {
    input,
    output,
    cacheWrite5m: countOf(call.cacheWrite5m) ?? 0,
    cacheWrite1h: countOf(call.cacheWrite1h) ?? 0,
    cacheRead: countOf(call.cacheRead) ?? 0,
  };
}

const textOr = (value: unknown, fallback: string) =>
  typeof value === "string" ? value : fallback;

/**
 * A System One judgment that reached a model has input tokens and a cost; one
 * that did not (mode off, no provider or key, timeout, rate limit) has neither.
 * It has no output tokens, so it is counted on its input alone.
 */
function systemOneCall(
  call: LoggedEvent
): { model: string; tokens: Tokens; cost: number | null } | null {
  if (typeof call.model !== "string") return null;
  const input = countOf(call.inputTokens);
  if (input === null) return null;
  const tokens: Tokens = {
    input,
    output: 0,
    cacheWrite5m: 0,
    cacheWrite1h: 0,
    cacheRead: 0,
  };
  const cost = countOf(call.costUsd) ?? costOfUsage(call.model, tokens, call.ts);

  return { model: call.model, tokens, cost };
}

export function readPalInference(
  events: LoggedEvent[],
  now: Date = new Date()
): PalInferenceUsage {
  const horizons = horizonsFrom(now);
  const result: PalInferenceUsage = {
    buckets: emptyTimeBuckets(),
    byModel: {},
    byCaller: {},
  };

  for (const e of events) {
    if (e.type === "judge_call") {
      const call = systemOneCall(e);
      if (call === null) continue;
      const caller = textOr(e.caller, "anonymous");

      addToWindows(result.buckets, e.ts, horizons, (b) =>
        addCall(b, call.tokens, call.cost)
      );

      result.byModel[call.model] ??= emptyTimeBuckets();
      addToWindows(result.byModel[call.model], e.ts, horizons, (b) =>
        addCall(b, call.tokens, call.cost)
      );

      result.byCaller[caller] ??= emptyBucket();
      addCall(result.byCaller[caller], call.tokens, call.cost);
      continue;
    }

    if (e.type !== "inference_call") continue;
    const tokens = inferenceTokens(e);
    if (tokens === null) continue;
    const model = textOr(e.model, "unknown");
    const caller = textOr(e.caller, "anonymous");

    addToTimeBuckets(result.buckets, e.ts, model, tokens, horizons);

    result.byModel[model] ??= emptyTimeBuckets();
    addToTimeBuckets(result.byModel[model], e.ts, model, tokens, horizons);

    result.byCaller[caller] ??= emptyBucket();
    addToBucket(result.byCaller[caller], model, tokens, e.ts);
  }

  return result;
}

export function grandTotal(buckets: Bucket[]): Bucket {
  const grand = emptyBucket();

  for (const bucket of buckets) {
    grand.input += bucket.input;
    grand.output += bucket.output;
    grand.cacheWrite5m += bucket.cacheWrite5m;
    grand.cacheWrite1h += bucket.cacheWrite1h;
    grand.cacheRead += bucket.cacheRead;
    grand.cost += bucket.cost;
    grand.calls += bucket.calls;
    grand.unpriced += bucket.unpriced;
  }

  return grand;
}

export function mergeTimeBuckets(all: TimeBuckets[]): TimeBuckets {
  return {
    today: grandTotal(all.map((b) => b.today)),
    week: grandTotal(all.map((b) => b.week)),
    month: grandTotal(all.map((b) => b.month)),
    total: grandTotal(all.map((b) => b.total)),
  };
}
