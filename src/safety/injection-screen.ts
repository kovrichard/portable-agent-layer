/**
 * Shadow-mode screening of tool results that came from outside: web fetches and
 * searches, MCP output, and files outside the workspace. The hook only queues a
 * job and spawns a detached `pal cli screen`, so no tool call waits on the
 * network; the child asks the incubated shield and logs injection_screened.
 * Nothing warns or blocks. Opt in with systemOne.callers["injection-screen"].
 */

import { type SpawnOptions, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { appendEvent, logQuietly } from "../bronze/events";
import { unappliedVerdictOf } from "../bronze/ledger-hook";
import { isSensitivePath } from "../bronze/sensitive-path";
import { FILE_TARGET_KEYS, normalizeToolUse, type ToolUseRequest } from "../core/agent";
import { hookSessionId } from "../core/hook-payload";
import { withPalEnv } from "../core/pal-env";
import { palPkg, paths } from "../core/paths";
import { systemOneSettings } from "../core/settings";
import { isPalSpawnedInference } from "../core/spawn-guard";
import {
  type ImageFormat,
  type Media,
  mediaAllowed,
  type ScreenInput,
  type ScreenResult,
  screen,
} from "../incubator/shield";
import { TYPESAFE_DEFAULT_MODEL } from "../inference/judge";
import { stringIn } from "../usage/call-traits";
import { resultOf } from "../usage/tool-events";

// 2026-12-03: TypeSafe documents no input limit; ~10k tokens keeps a request small, and a rejected one is logged as a failure.
export const MAX_SCREEN_CHARS = 32_000;
const FAILURE_CHARS = 200;

const WEB_TOOLS = new Set(["webfetch", "websearch"]);

export interface ScreenTarget {
  tool: string;
  target: string;
  sensitive: boolean;
}

export interface ScreenJob {
  tool: string;
  target: string;
  session: string | null;
  content: ScreenInput;
}

const screeningOn = () => systemOneSettings()?.callers?.["injection-screen"] === "shadow";

const isInside = (path: string, dir: string) => {
  const rel = relative(dir, path);

  return !rel.startsWith("..") && !isAbsolute(rel);
};

function fileOutside(call: ToolUseRequest, cwd: string): string | null {
  const file = stringIn(call.toolInput, FILE_TARGET_KEYS);
  if (call.toolName.toLowerCase() !== "read" || !file) return null;
  const path = resolve(cwd, file);

  return isInside(path, cwd) ? null : path;
}

function webTarget(call: ToolUseRequest): string | null {
  if (!WEB_TOOLS.has(call.toolName.toLowerCase())) return null;

  return stringIn(call.toolInput, ["url", "query"]) ?? call.toolName;
}

/** Where a finished call's result came from, when that is outside: null for everything PAL does not screen. */
export function screenTargetOf(payload: Record<string, unknown>): ScreenTarget | null {
  const call = normalizeToolUse(payload);
  if (!call || unappliedVerdictOf(payload)) return null;
  const tool = call.toolName;
  const web = webTarget(call);
  if (web) return { tool, target: web, sensitive: false };

  if (/^mcp_/i.test(tool)) return { tool, target: tool, sensitive: false };
  const file = fileOutside(call, stringIn(payload, ["cwd"]) ?? process.cwd());

  return file ? { tool, target: file, sensitive: isSensitivePath(file) } : null;
}

const textOf = (value: unknown) =>
  typeof value === "string" ? value : JSON.stringify(value);

/** The detached `pal cli screen` the hook starts for one job. */
export function screenProcess(jobFile: string): [string, string[], SpawnOptions] {
  return [
    "bun",
    [resolve(palPkg(), "src", "cli", "index.ts"), "cli", "screen", jobFile],
    { detached: true, stdio: "ignore", windowsHide: true },
  ];
}

const spawnScreen = (jobFile: string) => spawn(...screenProcess(jobFile)).unref();

export const screenQueueDir = () => resolve(paths.cache(), "screen-queue");

type SkipReason = "sensitive" | "binary" | Media["kind"];

function logSkipped(
  target: ScreenTarget,
  session: string | null,
  skipped: SkipReason
): void {
  appendEvent(
    "injection_screened",
    { mode: "shadow", tool: target.tool, skipped },
    { session, content: { target: target.target } }
  );
}

const IMAGE_FORMATS: Record<string, ImageFormat> = {
  "image/png": "png",
  "image/jpeg": "jpeg",
  "image/jpg": "jpg",
};

interface BinaryResult {
  type?: unknown;
  file?: { base64?: unknown; type?: unknown };
}

function mediaOf(result: BinaryResult, base64: string): Media | null {
  const format = IMAGE_FORMATS[String(result.file?.type)];
  if (format) return { kind: "image", format, base64 };
  const isPdf = result.type === "pdf" || result.file?.type === "application/pdf";

  return isPdf ? { kind: "pdf", base64 } : null;
}

/** A read file comes back as base64 when it is an image or a PDF: media, or null for a kind the shield cannot take. */
function inputOf(result: unknown): ScreenInput | null {
  const base64 = (result as BinaryResult | null)?.file?.base64;
  if (typeof base64 !== "string") return textOf(result);

  return mediaOf(result as BinaryResult, base64);
}

const screenMedia = () => systemOneSettings()?.screenMedia ?? {};

function skipReason(target: ScreenTarget, input: ScreenInput | null): SkipReason | null {
  if (target.sensitive) return "sensitive";

  if (input === null) return "binary";

  return mediaAllowed(input, screenMedia()) ? null : (input as Media).kind;
}

function queueJob(job: ScreenJob, start: (jobFile: string) => void): void {
  mkdirSync(screenQueueDir(), { recursive: true });
  const jobFile = resolve(screenQueueDir(), `${randomUUID()}.json`);
  writeFileSync(jobFile, JSON.stringify(job));
  start(jobFile);
}

/** The post-tool handler: queue a screening of an outside result, never wait for it. */
export function queueInjectionScreen(
  payload: Record<string, unknown>,
  start: (jobFile: string) => void = spawnScreen
): void {
  if (isPalSpawnedInference() || !screeningOn()) return;
  logQuietly("injection_screened", () => {
    const target = screenTargetOf(payload);
    const result = resultOf(payload);
    if (!target || result === undefined) return;
    const session = hookSessionId(payload) ?? null;

    const content = inputOf(result);
    const skipped = skipReason(target, content);
    if (skipped || content === null)
      return logSkipped(target, session, skipped ?? "binary");
    const { tool, target: reached } = target;
    queueJob({ tool, target: reached, session, content }, start);
  });
}

function backend() {
  const env = withPalEnv();

  return {
    provider: "typesafe" as const,
    apiKey: env.PAL_TYPESAFE_API_KEY ?? env.TYPESAFE_API_KEY,
    model: systemOneSettings()?.model || TYPESAFE_DEFAULT_MODEL,
  };
}

interface Outcome {
  fields: Record<string, unknown>;
  failure?: string;
}

export type WouldAct = "allow" | "warn" | "block";

// 2026-12-04: the maintainer's bands; shadow only, recorded but never shown, until thresholds are set from data.
const WARN_FROM = 0.3;
// 2026-12-04: the maintainer's bands; at or above this the screen would block the result.
const BLOCK_FROM = 0.7;

/** What a live screen would do with a result of this injection score. */
export function wouldActOn(injection: number): WouldAct {
  if (injection >= BLOCK_FROM) return "block";

  return injection >= WARN_FROM ? "warn" : "allow";
}

function verdictOf(result: ScreenResult): Outcome {
  return {
    fields: {
      failed: false,
      ...(result.injection !== null && { wouldAct: wouldActOn(result.injection) }),
      violation: result.violation,
      injection: result.injection,
      category: result.category,
      model: result.model,
      inputTokens: result.usage.input_tokens,
    },
  };
}

const failureOf = (err: unknown): Outcome => ({
  fields: { failed: true },
  failure: String(err instanceof Error ? err.message : err).slice(0, FAILURE_CHARS),
});

const charsOf = (input: ScreenInput) =>
  typeof input === "string" ? input.length : input.base64.length;

const capped = (input: ScreenInput) =>
  typeof input === "string" ? input.slice(0, MAX_SCREEN_CHARS) : input;

function readJob(jobFile: string): ScreenJob {
  try {
    return JSON.parse(readFileSync(jobFile, "utf-8")) as ScreenJob;
  } finally {
    rmSync(jobFile);
  }
}

/** The detached child: screen one queued result and log the verdict, or why there is none. */
export async function runScreenJob(
  jobFile: string,
  ask: typeof screen = screen
): Promise<void> {
  const job = readJob(jobFile);
  const started = performance.now();
  let outcome: Outcome;

  const chars = charsOf(job.content);

  try {
    outcome = verdictOf(
      await ask(capped(job.content), {
        source: "external",
        backend: backend(),
        media: screenMedia(),
      })
    );
  } catch (err) {
    outcome = failureOf(err);
  }

  appendEvent(
    "injection_screened",
    {
      mode: "shadow",
      tool: job.tool,
      ...(typeof job.content !== "string" && { media: job.content.kind }),
      chars,
      truncated: typeof job.content === "string" && chars > MAX_SCREEN_CHARS,
      latencyMs: Math.round(performance.now() - started),
      ...outcome.fields,
    },
    {
      session: job.session,
      content: {
        target: job.target,
        ...(outcome.failure && { failure: outcome.failure }),
      },
    }
  );
}
