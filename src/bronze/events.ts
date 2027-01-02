/**
 * The local event log: one append-only metadata stream every pattern, report
 * and dashboard is derived from. Events hold counts, durations, ids and enums;
 * any text goes to the content store, which never leaves the machine.
 */

import {
  appendFileSync,
  closeSync,
  existsSync,
  openSync,
  readdirSync,
  readFileSync,
  type Stats,
  statSync,
} from "node:fs";
import { resolve } from "node:path";
import { currentAttribution, type RecordAttribution } from "../core/actor";
import type { AgentType } from "../core/agent";
import { logError } from "../core/log";
import { boundProjectAt } from "../core/project-bindings";
import { originRemoteFromConfig } from "../core/remote";
import { raw as readSettings } from "../core/settings";
import { isShareableType, shareSettingsOf, sharingRule } from "../core/share-rules";
import { storeDir } from "./bronze";
import { currentChannel } from "./channel";
import { EVENT_FIELDS, type EventType } from "./event-fields";

export const EVENT_SCHEMA_VERSION = 1;
const MAX_STRING = 64;
const MAX_ARRAY = 50;

// answers keep their probabilities: question → answer → probabilities
const NESTING_DEPTH: Partial<Record<EventType, number>> = { judge_call: 2 };
type EventValue =
  string | number | boolean | null | EventValue[] | { [k: string]: EventValue };

interface EventEnvelope {
  v: number;
  id: string;
  ts: string;
  type: EventType;
  session: string | null;
  runtime: string;
  machine: string;
  actor: string;
  authority: string;
  channel: string | null;
  project: string | null;
  cwd: string;
  share?: true;
}

export type LoggedEvent = EventEnvelope & Record<string, unknown>;

export interface AppendOptions {
  id?: string;
  ts?: string;
  session?: string | null;
  runtime?: AgentType | "git" | "unknown";
  attribution?: Partial<RecordAttribution>;
  project?: string | null;
  channel?: string | null;
  cwd?: string;
  content?: Record<string, unknown>;
}

function isEventValue(value: unknown, maxDepth: number, depth = 0): value is EventValue {
  if (value === null || typeof value === "boolean") return true;

  if (typeof value === "number") return Number.isFinite(value);

  if (typeof value === "string") return value.length <= MAX_STRING;

  if (depth > maxDepth) return false;

  if (Array.isArray(value))
    return (
      value.length <= MAX_ARRAY &&
      value.every((v) => isEventValue(v, maxDepth, depth + 1))
    );

  if (typeof value === "object")
    return Object.values(value).every((v) => isEventValue(v, maxDepth, depth + 1));

  return false;
}

export function admittedFields(
  type: EventType,
  fields: Record<string, unknown>
): Record<string, EventValue> {
  const allowed: readonly string[] = EVENT_FIELDS[type];
  const maxDepth = NESTING_DEPTH[type] ?? 1;
  const kept: Record<string, EventValue> = {};

  for (const [name, value] of Object.entries(fields)) {
    if (allowed.includes(name) && isEventValue(value, maxDepth)) kept[name] = value;
  }

  return kept;
}

const projectByCwd = new Map<string, string | null>();

function projectOf(cwd: string): string | null {
  if (!projectByCwd.has(cwd)) {
    projectByCwd.set(cwd, boundProjectAt(cwd));
  }

  return projectByCwd.get(cwd) ?? null;
}

function monthOf(ts: string): string {
  return ts.slice(0, 7);
}

const eventsDir = () => storeDir("events");

export function contentDir(): string {
  return storeDir("event-text");
}

/** Empty when the folder this process started in was removed; the event is kept anyway. */
function workingDirectory(): string {
  try {
    return process.cwd();
  } catch {
    return "";
  }
}

function envelope(type: EventType, options: AppendOptions): EventEnvelope {
  const cwd = options.cwd ?? workingDirectory();

  return {
    v: EVENT_SCHEMA_VERSION,
    id: options.id ?? crypto.randomUUID(),
    ts: options.ts ?? new Date().toISOString(),
    type,
    session: options.session ?? null,
    ...currentAttribution(),
    ...(options.runtime && { runtime: options.runtime }),
    ...options.attribution,
    channel: options.channel !== undefined ? options.channel : currentChannel(),
    project: projectFor(options, cwd),
    cwd,
  };
}

const remoteByCwd = new Map<string, string | null>();

function remoteAt(cwd: string): string | null {
  if (!remoteByCwd.has(cwd)) remoteByCwd.set(cwd, originRemoteFromConfig(cwd));

  return remoteByCwd.get(cwd) ?? null;
}

/** The folder belongs to another project, so its remote says nothing about this event. */
function boundElsewhere(head: EventEnvelope): boolean {
  const folderProject = head.cwd ? projectOf(head.cwd) : null;

  return folderProject !== null && folderProject !== head.project;
}

/**
 * Stamped when a team share rule takes the event as it is written. Only
 * ticket, decision and project events are looked at, so every other append
 * pays one array check. Advisory until team sharing is enabled.
 */
function shareStamp(type: EventType, head: EventEnvelope): { share?: true } {
  if (!isShareableType(type)) return {};

  try {
    const settings = shareSettingsOf(readSettings().team);
    if (settings.share.length === 0) return {};

    const remote = head.cwd && !boundElsewhere(head) ? remoteAt(head.cwd) : null;

    return sharingRule({ type, project: head.project }, remote, settings) === null
      ? {}
      : { share: true };
  } catch (err) {
    logError("events:share-stamp", err);

    return {};
  }
}

function projectFor(options: AppendOptions, cwd: string): string | null {
  if (options.project !== undefined) return options.project;

  return cwd ? projectOf(cwd) : null;
}

/** Appends one event and returns its id, or null when the write failed. */
export function appendEvent(
  type: EventType,
  fields: Record<string, unknown>,
  options: AppendOptions = {}
): string | null {
  try {
    const head = envelope(type, options);
    const line = { ...head, ...shareStamp(type, head), ...admittedFields(type, fields) };
    appendFileSync(
      resolve(eventsDir(), `${monthOf(head.ts)}.jsonl`),
      `${JSON.stringify(line)}\n`
    );

    if (options.content) {
      const stored = { id: head.id, ts: head.ts, type, ...options.content };
      appendFileSync(
        resolve(contentDir(), `${monthOf(head.ts)}.jsonl`),
        `${JSON.stringify(stored)}\n`
      );
    }

    return head.id;
  } catch (err) {
    logError("events:append", err);

    return null;
  }
}

/** Asked before work that costs money and is limited by counting its events. */
export function canAppendEvents(now: Date = new Date()): boolean {
  try {
    closeSync(openSync(resolve(eventsDir(), `${monthOf(now.toISOString())}.jsonl`), "a"));

    return true;
  } catch (err) {
    logError("events:not-writable", err);

    return false;
  }
}

/** Runs a logging step so that nothing it does can fail the hook around it. */
export function logQuietly(label: string, write: () => void): void {
  try {
    write();
  } catch (err) {
    logError(`events:${label}`, err);
  }
}

export function parseLines<T = LoggedEvent>(file: string): T[] {
  if (!existsSync(file)) return [];

  return readFileSync(file, "utf-8")
    .split("\n")
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as T];
      } catch {
        return [];
      }
    });
}

interface ParsedMonth {
  size: number;
  mtimeMs: number;
  events: WeakRef<LoggedEvent[]>;
}

const parsedMonths = new Map<string, ParsedMonth>();

function unchangedSinceParsed(parsed: ParsedMonth | undefined, now: Stats) {
  return parsed?.size === now.size && parsed.mtimeMs === now.mtimeMs;
}

/** An append-only month parsed once per process while it stays the same size; the garbage collector may drop it between reads. */
function monthEvents(file: string): LoggedEvent[] {
  let now: Stats;

  try {
    now = statSync(file);
  } catch {
    return [];
  }

  const parsed = parsedMonths.get(file);
  const kept = unchangedSinceParsed(parsed, now) ? parsed?.events.deref() : undefined;
  if (kept) return kept;
  const events = parseLines(file);
  parsedMonths.set(file, {
    size: now.size,
    mtimeMs: now.mtimeMs,
    events: new WeakRef(events),
  });

  return events;
}

export interface BronzeMonth {
  month: string;
  file: string;
}

function monthsIn(dir: string): BronzeMonth[] {
  if (!existsSync(dir)) return [];

  return readdirSync(dir)
    .filter((f) => /^\d{4}-\d{2}\.jsonl$/.test(f))
    .sort()
    .map((f) => ({ month: f.slice(0, 7), file: resolve(dir, f) }));
}

/** Every month the event log holds, oldest first. */
export const bronzeMonths = (): BronzeMonth[] => monthsIn(eventsDir());

/** Every month of event text, oldest first: each line is one event's text, keyed by its id and type. */
export const eventTextMonths = (): BronzeMonth[] => monthsIn(contentDir());

export const eventsOfMonth = (month: BronzeMonth): LoggedEvent[] =>
  monthEvents(month.file);

/** Every id already in the log, so a source read twice appends nothing new. */
export function loggedEventIds(): Set<string> {
  const dir = eventsDir();

  return new Set(
    readdirSync(dir)
      .filter((f) => f.endsWith(".jsonl"))
      .flatMap((f) => monthEvents(resolve(dir, f)))
      .map((e) => e.id)
  );
}

export function eventMonthFile(month: Date): string {
  return resolve(eventsDir(), `${monthOf(month.toISOString())}.jsonl`);
}

export function eventsInMonth(type: EventType, month: Date): LoggedEvent[] {
  const file = eventMonthFile(month);

  return monthEvents(file).filter((e) => e.type === type);
}

export function allEventsSince(since: Date): LoggedEvent[] {
  const dir = eventsDir();
  const sinceTs = since.toISOString();
  const fromMonth = monthOf(sinceTs);

  return readdirSync(dir)
    .filter((f) => f.endsWith(".jsonl") && f.slice(0, 7) >= fromMonth)
    .sort()
    .flatMap((f) => monthEvents(resolve(dir, f)))
    .filter((e) => e.ts >= sinceTs);
}

export function eventsSince(type: EventType, since: Date): LoggedEvent[] {
  return allEventsSince(since).filter((e) => e.type === type);
}
