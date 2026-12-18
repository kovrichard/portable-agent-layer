import {
  spawnTranscriptPreserve,
  type TranscriptAgent,
} from "../../bronze/transcript-preserve";
import { type AgentType, agentFromArgv } from "../../core/agent";

/**
 * Cursor runs sessionEnd after its shell host is gone, so no close hook can copy
 * its transcripts; the copy runs after every turn instead, skipping what is unchanged.
 */
export function preserveTranscriptsAfterTurn(
  agent: AgentType | undefined = agentFromArgv(),
  spawnPreserve: (agents: TranscriptAgent[]) => void = spawnTranscriptPreserve
): void {
  if (agent === "cursor") spawnPreserve(["cursor"]);
}
