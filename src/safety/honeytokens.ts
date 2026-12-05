/**
 * Plants the shield's decoy credentials beside the real ones and removes them.
 * Bronze holds each plant and removal but no key material, so a search through
 * bronze never looks like a touch. The CLI loads this, so it stays light.
 */

import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { appendEvent } from "../bronze/events";
import { paths } from "../core/paths";
import {
  apiKeyDecoy,
  awsDecoy,
  type FileKind,
  githubDecoy,
  type Honeytoken,
  type HoneytokenKind,
  kubeDecoy,
  markersOf,
  npmDecoy,
  sshDecoy,
} from "../incubator/shield";

// 2026-12-04: one decoy in ~/.ssh and one in ~/.aws, as new files beside the real ones
const PLACES: { kind: FileKind; at: string; make: () => string }[] = [
  { kind: "ssh", at: ".ssh/id_rsa_backup", make: sshDecoy },
  { kind: "aws", at: ".aws/credentials.old", make: awsDecoy },
  // 2026-12-04: more decoys; each sits beside the real file its tool reads, under a name no tool opens
  { kind: "github", at: ".config/gh/hosts.yml.bak", make: githubDecoy },
  { kind: "npm", at: ".npmrc.bak", make: npmDecoy },
  { kind: "kube", at: ".kube/config-prod.bak", make: kubeDecoy },
];

// 2026-12-04: a context note and an env var too; a name no tool reads, so nothing real picks the fake up
export const ENV_DECOY_NAME = "PROD_ADMIN_TOKEN";

const FILELESS: {
  kind: HoneytokenKind;
  where: string;
  names: string[];
  prefix: string;
}[] = [
  {
    kind: "context",
    where: "the agent's session context",
    names: [],
    prefix: "sk_live_",
  },
  {
    kind: "env",
    where: `$${ENV_DECOY_NAME} in the agent's shell`,
    names: [ENV_DECOY_NAME],
    prefix: "pat_",
  },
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

  return existsSync(path) ? "a file is already there" : null;
}

interface PlantOptions {
  canaryId?: string;
  createdDir?: string;
  session?: string;
}

/** Creates `dir` and any missing parents (mode 700); returns the topmost one it created, if any. */
function createMissingDirs(dir: string): string | undefined {
  let topmost: string | undefined;

  for (let d = dir; !existsSync(d) && dirname(d) !== d; d = dirname(d)) topmost = d;

  if (topmost) mkdirSync(dir, { recursive: true, mode: 0o700 });

  return topmost;
}

function plantAt(
  kind: FileKind,
  path: string,
  make: () => string,
  options: PlantOptions = {}
): Honeytoken {
  const content = make();
  const createdDir = options.createdDir ?? createMissingDirs(dirname(path));
  writeFileSync(path, content, { mode: 0o600, flag: "wx" });
  const token = {
    id: randomUUID().slice(0, 8),
    kind,
    path,
    markers: markersOf(kind, content),
    ...(createdDir ? { createdDir } : {}),
  };
  appendEvent(
    "honeytoken_planted",
    { kind, canaryId: options.canaryId },
    { session: options.session, content: { token: token.id, path, createdDir } }
  );

  return token;
}

function removeCreatedDirs(token: Honeytoken): void {
  if (!(token.path && token.createdDir)) return;

  for (
    let dir = dirname(token.path);
    dir.startsWith(token.createdDir);
    dir = dirname(dir)
  ) {
    if (readdirSync(dir).length > 0) return;

    rmdirSync(dir);
  }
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
  saveRegistry([...planted, ...plantFileless(planted, report)]);

  return report;
}

function plantFileless(planted: Honeytoken[], report: string[]): Honeytoken[] {
  return FILELESS.flatMap(({ kind, where, names, prefix }) => {
    if (planted.some((t) => t.kind === kind)) {
      report.push(`${where}: skipped, already planted`);

      return [];
    }

    const token = {
      id: randomUUID().slice(0, 8),
      kind,
      path: null,
      names,
      markers: [apiKeyDecoy(prefix)],
    };
    appendEvent(
      "honeytoken_planted",
      { kind },
      { content: { token: token.id, path: null } }
    );
    report.push(`${where}: planted`);

    return [token];
  });
}

export const whereOf = (kind: HoneytokenKind) =>
  FILELESS.find((f) => f.kind === kind)?.where ?? kind;

/** The planted decoy of a kind that has no file, for the hook that hands it to the agent. */
export function filelessHoneytoken(kind: "context" | "env"): Honeytoken | null {
  return plantedHoneytokens().find((t) => t.kind === kind) ?? null;
}

function untouched(token: Honeytoken): boolean {
  if (token.path === null || !existsSync(token.path)) return true;
  const now = markersOf(token.kind as FileKind, readFileSync(token.path, "utf-8"));

  return now.join("\n") === token.markers.join("\n");
}

export interface DecoyContent {
  make: () => string;
  canaryId?: string;
  session?: string;
}

function removeUntouched(token: Honeytoken): boolean {
  if (!untouched(token)) return false;

  if (token.path) rmSync(token.path, { force: true });
  appendEvent(
    "honeytoken_removed",
    { kind: token.kind, kept: false },
    { content: { token: token.id, path: token.path } }
  );

  return true;
}

function replaceOne(
  kind: FileKind,
  content: DecoyContent,
  planted: Honeytoken[],
  home: string
): { planted: Honeytoken[]; line: string } {
  const at = PLACES.find((p) => p.kind === kind)?.at ?? kind;
  const path = resolve(home, at);
  const current = planted.find((t) => t.path === path);

  if (current && !removeUntouched(current))
    return { planted, line: `~/${at}: kept, its content changed since it was planted` };

  const rest = planted.filter((t) => t !== current);
  const skip = whyNotPlant(path, rest);
  if (skip) return { planted: rest, line: `~/${at}: skipped, ${skip}` };

  const options = {
    canaryId: content.canaryId,
    createdDir: current?.createdDir,
    session: content.session,
  };

  return {
    planted: [...rest, plantAt(kind, path, content.make, options)],
    line: `~/${at}: planted`,
  };
}

/** The kinds whose decoy could be (re)planted now: nothing is there, or only PAL's own decoy, unchanged. */
export function plantableKinds<K extends FileKind>(
  kinds: readonly K[],
  home: string = homedir()
): K[] {
  const planted = plantedHoneytokens();

  return kinds.filter((kind) => {
    const path = resolve(home, PLACES.find((p) => p.kind === kind)?.at ?? kind);
    const current = planted.find((t) => t.path === path);

    return current ? untouched(current) : !existsSync(path);
  });
}

/** Swaps each named decoy for new content, but only one still as planted; a changed one is kept for you to look at. */
export function replaceDecoys(
  contents: Partial<Record<FileKind, DecoyContent>>,
  home: string = homedir()
): string[] {
  let planted = plantedHoneytokens();
  const report: string[] = [];

  for (const [kind, content] of Object.entries(contents) as [FileKind, DecoyContent][]) {
    const outcome = replaceOne(kind, content, planted, home);
    planted = outcome.planted;
    report.push(outcome.line);
  }

  saveRegistry(planted);

  return report;
}

/** The plain decoy of a kind, the one planted when nothing calls home. */
export const plainDecoy = (kind: FileKind): DecoyContent => ({
  make: PLACES.find((p) => p.kind === kind)?.make ?? (() => ""),
});

/** Deletes each decoy still as planted; one that changed is kept for you to look at. */
export function removeHoneytokens(): string[] {
  const report = plantedHoneytokens().map((token) => {
    const kept = !untouched(token);
    if (!kept && token.path) {
      rmSync(token.path, { force: true });
      removeCreatedDirs(token);
    }

    appendEvent(
      "honeytoken_removed",
      { kind: token.kind, kept },
      { content: { token: token.id, path: token.path } }
    );

    return `${token.path ?? whereOf(token.kind)}: ${kept ? "kept, its content changed since it was planted" : "removed"}`;
  });
  saveRegistry([]);

  return report;
}
