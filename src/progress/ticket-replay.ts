/**
 * A project's ticket log rebuilt from bronze. Bronze files are read line by line,
 * never whole: the event text of one month passes a hundred megabytes.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { storeDir, storeLocation } from "../bronze/bronze";
import { contentDir, loggedEventIds } from "../bronze/events";
import { transcriptLines } from "../bronze/transcript-lines";
import { recordTicketLine, ticketEventId } from "./ticket-events";
import { serializeTicket, type TicketState, ticketLogIn } from "./tickets";

function monthFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];

  return readdirSync(dir)
    .filter((name) => name.endsWith(".jsonl"))
    .sort()
    .map((name) => resolve(dir, name));
}

async function* ticketRecordsIn(dir: string): AsyncGenerator<Record<string, unknown>> {
  for (const file of monthFiles(dir))
    for await (const { text } of transcriptLines(file)) {
      if (!text.includes('"type":"ticket"')) continue;

      try {
        const record = JSON.parse(text) as Record<string, unknown>;
        if (record.type === "ticket") yield record;
      } catch {}
    }
}

type TicketText = Pick<TicketState, "title" | "text">;

async function ticketTexts(): Promise<Map<string, TicketText>> {
  const texts = new Map<string, TicketText>();

  for await (const record of ticketRecordsIn(contentDir()))
    if (typeof record.text === "string")
      texts.set(String(record.id), {
        text: record.text,
        title: typeof record.title === "string" ? record.title : undefined,
      });

  return texts;
}

function lineOf(event: Record<string, unknown>, { title, text }: TicketText): string {
  const { ticket, status, at, since, was } = event as unknown as TicketState;

  return serializeTicket({ at, ticket, status, title, text, since, was });
}

/** The project's ticket log as bronze holds it, one line per recorded event. */
export async function ticketLinesInBronze(project: string): Promise<string[]> {
  const texts = await ticketTexts();
  const lines = new Map<string, string>();

  for await (const event of ticketRecordsIn(storeDir("events"))) {
    const id = String(event.id);
    const text = texts.get(id);
    if (event.iscProject === project && text !== undefined && !lines.has(id))
      lines.set(id, lineOf(event, text));
  }

  return [...lines.values()];
}

export interface TicketLogCheck {
  /** Lines the log holds that bronze does not: rebuilding would lose them. */
  missingInBronze: string[];
  /** Lines bronze holds that the log does not. */
  missingInLog: string[];
}

function logLines(projectDir: string): string[] {
  const file = ticketLogIn(projectDir);

  return existsSync(file) ? readFileSync(file, "utf-8").split("\n").filter(Boolean) : [];
}

const projectDirOf = (project: string) =>
  resolve(storeLocation("project-history"), project);

/** Compares the log with bronze as sets: replay reads lines by `at`, never by position. */
export async function checkTicketLog(project: string): Promise<TicketLogCheck> {
  const inLog = new Set(logLines(projectDirOf(project)));
  const inBronze = new Set(await ticketLinesInBronze(project));

  return {
    missingInBronze: [...inLog].filter((line) => !inBronze.has(line)),
    missingInLog: [...inBronze].filter((line) => !inLog.has(line)),
  };
}

/** Lines of the log with no event yet: written before tickets reached bronze, or synced in from such a machine. */
export function unrecordedTicketLines(
  project: string,
  known: Set<string> = loggedEventIds()
): string[] {
  return [...new Set(logLines(projectDirOf(project)))].filter(
    (line) => !known.has(ticketEventId(project, line))
  );
}

/** The log wins: each line bronze lacks is recorded. */
export function adoptTicketLog(
  project: string,
  known: Set<string> = loggedEventIds()
): number {
  const lines = unrecordedTicketLines(project, known);

  for (const line of lines) recordTicketLine(project, line);

  return lines.length;
}

export class TicketLogLossError extends Error {}

/** Bronze wins: the log is rewritten from it, refused while the log holds a line bronze would drop. */
export async function rebuildTicketLog(project: string): Promise<number> {
  const { missingInBronze } = await checkTicketLog(project);
  if (missingInBronze.length > 0)
    throw new TicketLogLossError(
      `${missingInBronze.length} line(s) of ${project}'s ticket log are not in bronze; run pal cli project ticket-log adopt ${project} first`
    );
  const lines = await ticketLinesInBronze(project);
  await writeFile(
    ticketLogIn(projectDirOf(project)),
    lines.map((line) => `${line}\n`).join("")
  );

  return lines.length;
}

/** Every project folder that holds a ticket log. */
export function projectsWithTicketLogs(): string[] {
  const base = storeLocation("project-history");
  if (!existsSync(base)) return [];

  return readdirSync(base).filter((project) =>
    existsSync(ticketLogIn(resolve(base, project)))
  );
}
