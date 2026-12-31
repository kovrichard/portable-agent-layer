/**
 * Spawned, never awaited — copies agent transcripts into PAL's raw store in a
 * process of its own, so no session waits on the gzip. Arguments name the
 * agents to copy (`cursor`); none means every agent.
 */

import {
  preserveTranscriptsOnce,
  transcriptSources,
} from "../bronze/transcript-preserve";
import { logError } from "../core/log";
import { recordHookRunOnExit } from "../usage/hook-run";

recordHookRunOnExit();

try {
  await preserveTranscriptsOnce(transcriptSources(process.argv.slice(2)));
} catch (err) {
  logError("PreserveTranscripts", err);
}
