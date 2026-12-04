/**
 * Plants the shield's decoy credentials beside the real ones and logs every tool
 * call that touches one, in shadow. Bronze holds each plant and removal but no
 * key material, so a search through bronze never looks like a touch.
 */

import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { appendEvent, logQuietly } from "../bronze/events";
import { FILE_TARGET_KEYS, normalizeToolUse } from "../core/agent";
import { hookSessionId } from "../core/hook-payload";
import { paths } from "../core/paths";
import {
  awsDecoy,
  type Honeytoken,
  type HoneytokenKind,
  honeytokenTouches,
  markersOf,
  sshDecoy,
} from "../incubator/shield";
import { stringIn } from "../usage/call-traits";
import { resultOf } from "../usage/tool-events";
import { COMMAND_KEYS } from "./secret-guard-shadow";

// 2026-12-04: Rico: one decoy in ~/.ssh and one in ~/.aws, as new files beside the real ones
const PLACES: { kind: HoneytokenKind; at: string; make: () => string }[] = [
  { kind: "ssh", at: ".ssh/id_rsa_backup", make: sshDecoy },
  { kind: "aws", at: ".aws/credentials.old", make: awsDecoy },
];

const registryFile = () => resolve(paths.state(), "honeytokens.json");

export function plantedHoneytokens(): Honeytoken[] {
  const file = registryFile();
  if (!existsSync(file)) return [];

  try {
    return JSON.parse(readFileSync(file, "utf-8")) as Honeytoken[];
  } catch (err) {
    throw new Error(`The honeytoken list at ${file} is unreadable: ${err}`);
  }
}

function saveRegistry(tokens: Honeytoken[]): void {
  writeFileSync(registryFile(), `${JSON.stringify(tokens, null, 2)}\n`);
}

function whyNotPlant(path: string, planted: Honeytoken[]): string | null {
  if (planted.some((t) => t.path === path)) return "already planted";

  if (!existsSync(dirname(path))) return `${dirname(path)} does not exist`;

  return existsSync(path) ? "a file is already there" : null;
}

function plantAt(kind: HoneytokenKind, path: string, make: () => string): Honeytoken {
  const content = make();
  writeFileSync(path, content, { mode: 0o600, flag: "wx" });
  const token = {
    id: randomUUID().slice(0, 8),
    kind,
    path,
    markers: markersOf(kind, content),
  };
  appendEvent("honeytoken_planted", { kind }, { content: { token: token.id, path } });

  return token;
}

/** Writes each decoy that is not there yet under `home`, never over an existing file; one line per place. */
export function plantHoneytokens(home: string = homedir()): string[] {
  const planted = plantedHoneytokens();
  const report = PLACES.map(({ kind, at, make }) => {
    const path = resolve(home, at);
    const skip = whyNotPlant(path, planted);
    if (skip) return `~/${at}: skipped, ${skip}`;

    planted.push(plantAt(kind, path, make));

    return `~/${at}: planted`;
  });
  saveRegistry(planted);

  return report;
}

function untouched(token: Honeytoken): boolean {
  if (!existsSync(token.path)) return true;
  const now = markersOf(token.kind, readFileSync(token.path, "utf-8"));

  return now.join("\n") === token.markers.join("\n");
}

/** Deletes each decoy still as planted; one that changed is kept for you to look at. */
export function removeHoneytokens(): string[] {
  const report = plantedHoneytokens().map((token) => {
    const kept = !untouched(token);
    if (!kept) rmSync(token.path, { force: true });
    appendEvent(
      "honeytoken_removed",
      { kind: token.kind, kept },
      { content: { token: token.id, path: token.path } }
    );

    return `${token.path}: ${kept ? "kept, its content changed since it was planted" : "removed"}`;
  });
  saveRegistry([]);

  return report;
}

function textOf(value: unknown): string | undefined {
  if (value === undefined) return undefined;

  return typeof value === "string" ? value : JSON.stringify(value);
}

export function honeytokenEvents(payload: Record<string, unknown>, tokens: Honeytoken[]) {
  const call = normalizeToolUse(payload);
  if (!call || tokens.length === 0) return [];
  const touches = honeytokenTouches(
    {
      filePath: stringIn(call.toolInput, FILE_TARGET_KEYS) ?? undefined,
      command: stringIn(call.toolInput, COMMAND_KEYS) ?? undefined,
      input: JSON.stringify(call.toolInput),
      result: textOf(resultOf(payload)),
    },
    tokens
  );

  return touches.map(({ token, how }) => ({
    fields: { mode: "shadow", tool: call.toolName, kind: token.kind, how },
    session: hookSessionId(payload) ?? null,
    content: { token: token.id, path: token.path },
  }));
}

export function recordHoneytokenTouch(payload: Record<string, unknown>): void {
  logQuietly("honeytoken_touched", () => {
    for (const { fields, session, content } of honeytokenEvents(
      payload,
      plantedHoneytokens()
    ))
      appendEvent("honeytoken_touched", fields, { session, content });
  });
}
