/**
 * pal cli actor / pal cli machine — read and rename the two identities PAL keeps.
 *
 * Renaming touches no stored record: both subjects resolve a label on read, so
 * an id already written into a thread or a reflection reads under the new name
 * immediately. The registry entry is refreshed here so the change also travels
 * on the next export.
 */

import { logMachineNamed, MAX_MACHINE_LABEL } from "../bronze/machine-names";
import {
  actorFilePath,
  ensureActorRegistered,
  loadActor,
  setActorLabel,
} from "../core/actor";
import { shortId } from "../core/identity-store";
import {
  ensureRegistered,
  loadMachine,
  machineFilePath,
  setLabel,
} from "../core/machine";
import { knownMachines } from "../silver/machines";
import { log } from "../targets/log";
import { type Group, group, leaf, runCommand, UsageError } from "../tools/lib/command";

export type IdentitySubject = "actor" | "machine";

interface SubjectOps {
  /** What the id names, for the one-line description. */
  noun: string;
  details: string;
  read(): { id: string; label: string };
  rename(name: string): { id: string; label: string };
  register(): void;
  file(): string;
}

const SUBJECTS: Record<IdentitySubject, SubjectOps> = {
  actor: {
    noun: "who caused a record",
    details:
      "The actor travels with an export, so a shared memory can tell two people apart.",
    read: () => loadActor(),
    rename: (name) => setActorLabel(name),
    register: () => {
      ensureActorRegistered();
    },
    file: () => actorFilePath(),
  },
  machine: {
    noun: "where a record was written",
    details: "The machine's label and id never leave this machine.",
    read: () => loadMachine(),
    rename: (name) => {
      if (name.length > MAX_MACHINE_LABEL)
        throw new UsageError(`a machine name is at most ${MAX_MACHINE_LABEL} characters`);
      const before = loadMachine();
      const updated = setLabel(name);
      if (updated.label !== before.label)
        logMachineNamed({ ...updated, since: new Date().toISOString() });

      return updated;
    },
    register: () => {
      ensureRegistered();
    },
    file: () => machineFilePath(),
  },
};

function show(subject: IdentitySubject): number {
  const ops = SUBJECTS[subject];
  const { id, label } = ops.read();
  console.log(`${subject}: ${label} (${shortId(id)}) — ${ops.noun}`);
  console.log(`  id:   ${id}`);
  console.log(`  file: ${ops.file()}`);

  return 0;
}

function rename(subject: IdentitySubject, name: string): number {
  const ops = SUBJECTS[subject];
  const before = ops.read();
  const after = ops.rename(name);
  ops.register();

  if (after.label === before.label) {
    log.info(`${subject} is already named ${after.label}`);

    return 0;
  }

  log.success(`${subject} renamed: ${before.label} → ${after.label}`);

  return 0;
}

function renameTo(subject: IdentitySubject, words: string[]): number {
  const name = words.join(" ").trim();
  if (!name) throw new UsageError("the name is empty");

  return rename(subject, name);
}

function listMachines(): number {
  const self = loadMachine().id;
  const machines = knownMachines();
  if (machines.length === 0) console.log("No machine names recorded yet.");

  for (const machine of machines) {
    const here = machine.machineId === self ? "  (this machine)" : "";
    console.log(
      `${machine.label} (${shortId(machine.machineId)}) — ${machine.os || "unknown os"}, named ${machine.since.slice(0, 10)}${here}`
    );
  }

  return 0;
}

const machineListCommand = leaf({
  summary: "Every synced machine under its current name, read from silver",
  run: listMachines,
});

export function identityCommand(subject: IdentitySubject): Group {
  const { noun, details } = SUBJECTS[subject];

  return group({
    summary: `Show or rename this ${subject} — ${noun}`,
    details,
    fallback: "show",
    commands: {
      show: leaf({
        summary: `Show this ${subject}'s label and id`,
        run: () => show(subject),
      }),
      label: leaf({
        summary: `Rename the ${subject}; stored records read under the new name at once`,
        args: "<name...>",
        run: ({ positionals }) => renameTo(subject, positionals),
      }),
      ...(subject === "machine" && { list: machineListCommand }),
    },
  });
}

export function runIdentity(subject: IdentitySubject, args: string[]): Promise<number> {
  return runCommand(identityCommand(subject), args, ["pal", "cli", subject]);
}
