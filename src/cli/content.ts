import {
  preserveTranscriptsOnce,
  transcriptArchive,
} from "../bronze/transcript-preserve";
import { retentionSettings } from "../core/settings";
import {
  expiredRawCopies,
  pruneRawCopies,
  type RawCopy,
} from "../tools/lib/collectors/raw-retention";
import { group, leaf, UsageError } from "../tools/lib/command";
import { confirmedDeletion, positiveInteger, sizeLabel } from "./prune-prompt";

async function printPreserve(): Promise<undefined> {
  const result = await preserveTranscriptsOnce();
  if (!result) {
    console.log("Another copy is already running.");

    return;
  }

  console.log(
    `Copied ${result.copied}, unchanged ${result.unchanged}, failed ${result.failed}`
  );
}

const total = (copies: RawCopy[]) => copies.reduce((sum, copy) => sum + copy.bytes, 0);

function daysFrom(flag: string | undefined): number {
  if (flag !== undefined) return positiveInteger(flag, "--older-than");
  const days = retentionSettings().rawDays;
  if (!days)
    throw new UsageError(
      "No retention.rawDays set: pass --older-than DAYS, or set retention.rawDays"
    );

  return days;
}

async function prune(values: {
  "older-than"?: string;
  "dry-run"?: boolean;
  yes?: boolean;
}): Promise<void> {
  const days = daysFrom(values["older-than"]);
  const now = Date.now();
  const doomed = expiredRawCopies(transcriptArchive(), days, now);
  console.log(
    `${doomed.length} copies older than ${days} days and fully read: ${sizeLabel(total(doomed))}`
  );

  if (doomed.length === 0 || values["dry-run"]) return;

  if (!(await confirmedDeletion(doomed.length, total(doomed), values.yes)))
    return void console.log("Nothing deleted");
  const deleted = await pruneRawCopies(days, "command", transcriptArchive(), now);
  if (!deleted) return void console.log("A copy is being written; try again shortly");
  console.log(`Deleted ${deleted.length} copies, ${sizeLabel(total(deleted))}`);
}

export const contentCommand = group({
  summary: "PAL's local content store (never exported)",
  details:
    "Claude Code deletes its transcripts after 30 days by default. preserve copies each one, gzipped, into records/raw/claude/, and runs on its own whenever a session closes; Cursor's agent transcripts go to records/raw/cursor/, copied after every Cursor turn. The content store never leaves this machine, so export skips it. Every copy stays unless retention.rawDays is set; then each collect deletes the Claude copies older than that which the event log has read to the end.",
  commands: {
    preserve: leaf({
      summary:
        "Copy Claude Code and Cursor transcripts, gzipped, before the agent deletes them",
      run: printPreserve,
    }),
    prune: leaf({
      summary:
        "Delete transcript copies older than N days that the event log fully read; asks first",
      options: {
        "older-than": {
          type: "string",
          value: "DAYS",
          description: "Age in days (default: retention.rawDays)",
        },
        "dry-run": {
          type: "boolean",
          description: "Show how much would be deleted, delete nothing",
        },
        yes: { type: "boolean", description: "Delete without asking" },
      },
      run: ({ values }) => prune(values),
    }),
  },
});
