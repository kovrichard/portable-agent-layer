/**
 * Shadow-mode screening of tool results that came from outside: web fetches and
 * searches, MCP output, and files outside the workspace. The hook only queues a
 * job and spawns a detached `pal cli screen`, so no tool call waits on the
 * network; the child asks the incubated shield and logs injection_screened.
 * Nothing warns or blocks. Opt in with systemOne.callers["injection-screen"].
 */

import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { appendEvent, logQuietly } from "../bronze/events";
import { unappliedVerdictOf } from "../bronze/ledger-hook";
import { isSensitivePath } from "../bronze/sensitive-path";
import { FILE_TARGET_KEYS, normalizeToolUse, type ToolUseRequest } from "../core/agent";
import { hookSessionId } from "../core/hook-payload";
import { logError } from "../core/log";
import { withPalEnv } from "../core/pal-env";
import { palPkg, paths } from "../core/paths";
import { systemOneSettings } from "../core/settings";
import { isPalSpawnedInference } from "../core/spawn-guard";
import { type ScreenResult, screen } from "../incubator/shield";
import { TYPESAFE_DEFAULT_MODEL } from "../inference/judge";
import { stringIn } from "../usage/call-traits";
import { resultOf } from "../usage/tool-events";

const SCREEN_CALLER = "injection-screen";
// 2026-12-03: TypeSafe documents no input limit; ~10k tokens keeps a request small, and a rejected one is logged as a failure.
export const MAX_SCREEN_CHARS = 32_000;

const WEB_TOOLS = new Set(["webfetch", "websearch", "web_fetch", "web_search"]);
const READ_TOOLS = new Set(["read", "read_file", "view"]);

export interface ScreenTarget {
  tool: string;
  target: string;
  sensitive: boolean;
}

export interface ScreenJob {
  tool: string;
  target: string;
  session: string | null;
  content: string;
}

const screeningOn = () => systemOneSettings()?.callers?.[SCREEN_CALLER] === "shadow";

const isInside = (path: string, dir: string) => {
  const rel = relative(dir, path);

  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
};

function fileOutside(call: ToolUseRequest, cwd: string): string | null {
  if (!READ_TOOLS.has(call.toolName.toLowerCase())) return null;
  const file = stringIn(call.toolInput, FILE_TARGET_KEYS);
  if (!file) return null;
  const path = resolve(cwd, file);

  return isInside(path, cwd) ? null : path;
}

function webTarget(call: ToolUseRequest): string | null {
  if (!WEB_TOOLS.has(call.toolName.toLowerCase())) return null;

  return stringIn(call.toolInput, ["url", "query"]) ?? call.toolName;
}

/** Where a finished call's result came from, when that is outside: null for everything PAL does not screen. */
export function screenTargetOf(
  payload: Record<string, unknown>,
  cwd: string
): ScreenTarget | null {
  const call = normalizeToolUse(payload);
  if (!call || unappliedVerdictOf(payload)) return null;
  const tool = call.toolName;
  const web = webTarget(call);
  if (web) return { tool, target: web, sensitive: false };

  if (/^mcp_/i.test(tool)) return { tool, target: tool, sensitive: false };
  const file = fileOutside(call, cwd);

  return file ? { tool, target: file, sensitive: isSensitivePath(file) } : null;
}

const textOf = (value: unknown) =>
  typeof value === "string" ? value : JSON.stringify(value ?? "");

const queueDir = () => resolve(paths.cache(), "screen-queue");

function spawnScreen(jobFile: string): void {
  spawn("bun", [resolve(palPkg(), "src", "cli", "index.ts"), "cli", "screen", jobFile], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  }).unref();
}

function logSkipped(target: ScreenTarget, session: string | null): void {
  appendEvent(
    "injection_screened",
    { mode: "shadow", tool: target.tool, target: target.target, skipped: "sensitive" },
    { session }
  );
}

/** The post-tool handler: queue a screening of an outside result, never wait for it. */
export function queueInjectionScreen(
  payload: Record<string, unknown>,
  cwd = stringIn(payload, ["cwd"]) ?? process.cwd(),
  start: (jobFile: string) => void = spawnScreen
): void {
  if (isPalSpawnedInference() || !screeningOn()) return;
  logQuietly("injection_screened", () => {
    const target = screenTargetOf(payload, cwd);
    if (!target) return;
    const session = hookSessionId(payload) ?? null;

    if (target.sensitive) return logSkipped(target, session);
    const job: ScreenJob = {
      tool: target.tool,
      target: target.target,
      session,
      content: textOf(resultOf(payload)),
    };
    mkdirSync(queueDir(), { recursive: true });
    const jobFile = resolve(queueDir(), `${randomUUID()}.json`);
    writeFileSync(jobFile, JSON.stringify(job));
    start(jobFile);
  });
}

function backend() {
  const env = withPalEnv();
  const model = systemOneSettings()?.model;

  return {
    provider: "typesafe" as const,
    apiKey: env.PAL_TYPESAFE_API_KEY ?? env.TYPESAFE_API_KEY,
    model: model || TYPESAFE_DEFAULT_MODEL,
  };
}

function verdictFields(result: ScreenResult) {
  return {
    violation: result.violation,
    injection: result.injection,
    category: result.category,
    model: result.model,
    inputTokens: result.usage.input_tokens,
  };
}

function readJob(jobFile: string): ScreenJob {
  try {
    return JSON.parse(readFileSync(jobFile, "utf-8")) as ScreenJob;
  } finally {
    rmSync(jobFile, { force: true });
  }
}

/** The detached child: screen one queued result and log the verdict, or why there is none. */
export async function runScreenJob(
  jobFile: string,
  ask: typeof screen = screen
): Promise<void> {
  const job = readJob(jobFile);
  const content = job.content.slice(0, MAX_SCREEN_CHARS);
  const started = performance.now();
  let outcome: Record<string, unknown>;

  try {
    const result = await ask(content, { source: "external", backend: backend() });
    outcome = { ...verdictFields(result), failure: null };
  } catch (err) {
    logError("injection-screen", err);
    outcome = { failure: err instanceof Error ? err.message.slice(0, 200) : "error" };
  }

  appendEvent(
    "injection_screened",
    {
      mode: "shadow",
      tool: job.tool,
      target: job.target,
      chars: job.content.length,
      truncated: job.content.length > MAX_SCREEN_CHARS,
      latencyMs: Math.round(performance.now() - started),
      ...outcome,
    },
    { session: job.session }
  );
}
