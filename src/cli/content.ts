import { preserveTranscriptsOnce } from "../bronze/transcript-preserve";
import { group, leaf } from "../tools/lib/command";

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

export const contentCommand = group({
  summary: "PAL's local content store (never exported)",
  details:
    "Claude Code deletes its transcripts after 30 days by default. preserve copies each one, gzipped, into records/raw/claude/, and runs on its own whenever a session closes. The content store never leaves this machine, so export skips it.",
  commands: {
    preserve: leaf({
      summary: "Copy Claude Code transcripts, gzipped, before Claude Code deletes them",
      run: printPreserve,
    }),
  },
});
