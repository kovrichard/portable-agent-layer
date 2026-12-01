/**
 * One `hook_run` event per PAL hook process: which hook, for which event and
 * session, its exit code, and the milliseconds since the process started.
 */

import { basename } from "node:path";
import { appendEvent, logQuietly } from "../bronze/events";

const run: { event: string | null; session: string | null; outputChars: number } = {
  event: null,
  session: null,
  outputChars: 0,
};

export function noteHookOutput(chunk: string | Uint8Array): void {
  run.outputChars += chunk.length;
}

let countingStdout = false;

/** What a hook prints is what the agent adds to its context. */
function countStdoutChars(): void {
  if (countingStdout) return;
  countingStdout = true;
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array, ...rest: unknown[]) => {
    noteHookOutput(chunk);

    return (write as (...args: unknown[]) => boolean)(chunk, ...rest);
  }) as typeof process.stdout.write;
}

function firstString(payload: Record<string, unknown>, names: string[]): string | null {
  const value = names.map((n) => payload[n]).find((v) => typeof v === "string" && v);

  return (value as string | undefined) ?? null;
}

export function noteHookPayload(payload: unknown): void {
  if (!payload || typeof payload !== "object") return;
  const fields = payload as Record<string, unknown>;
  run.event = firstString(fields, ["hook_event_name", "hookEventName"]);
  run.session = firstString(fields, ["session_id", "conversation_id", "sessionId"]);
}

export function noteHookPayloadText(text: string): void {
  try {
    noteHookPayload(JSON.parse(text));
  } catch {
    noteHookPayload(null);
  }
}

function hookName(entry: string): string {
  return basename(entry).replace(/\.[cm]?[jt]s$/, "");
}

/** The `--only=<part>` a hook was registered with, so two parts of one hook tell apart. */
function hookPart(argv: string[]): string | null {
  return argv.find((arg) => arg.startsWith("--only="))?.slice("--only=".length) ?? null;
}

export function logHookRun(
  entry: string,
  exitCode: number,
  durationMs: number = performance.now(),
  argv: string[] = process.argv
): void {
  logQuietly("hook_run", () =>
    appendEvent(
      "hook_run",
      {
        hook: hookName(entry),
        event: run.event,
        part: hookPart(argv),
        durationMs: Math.round(durationMs),
        exitCode,
        outputChars: run.outputChars,
      },
      { session: run.session, project: null }
    )
  );
}

type OnExit = (listener: (exitCode: number) => void) => void;

const onProcessExit: OnExit = (listener) => process.once("exit", listener);

export function recordHookRunOnExit(
  entry: string = process.argv[1] ?? "unknown",
  onExit: OnExit = onProcessExit
): void {
  countStdoutChars();
  onExit((exitCode) => logHookRun(entry, exitCode));
}
