/**
 * The running session's own conversation, for each agent whose adapter can find
 * it mid-turn. An agent missing here is not supported yet, and callers say so.
 */

import type { AdvisorEntry } from "../advisor/history";
import type { AgentType } from "../core/agent";
import {
  claudeEntries,
  claudeSessionId,
  claudeTranscriptPath,
} from "./claude/session-transcript";

interface SessionTranscript {
  sessionId: string;
  path: string;
  read: () => Promise<AdvisorEntry[]>;
}

export type TranscriptLookup = { found: SessionTranscript } | { missing: string };

function claudeSession(): TranscriptLookup {
  const sessionId = claudeSessionId();
  if (!sessionId)
    return {
      missing:
        "CLAUDE_CODE_SESSION_ID is not set: run this from inside a Claude Code session.",
    };
  const path = claudeTranscriptPath(sessionId);
  if (!path)
    return { missing: `No transcript found for Claude Code session ${sessionId}.` };

  return { found: { sessionId, path, read: () => claudeEntries(path) } };
}

const LOOKUPS: Partial<Record<AgentType, () => TranscriptLookup>> = {
  claude: claudeSession,
};

export function currentSessionTranscript(agent: AgentType): TranscriptLookup {
  const lookup = LOOKUPS[agent];
  if (!lookup)
    return {
      missing: `The advisor cannot read ${agent}'s session yet; only Claude Code is supported.`,
    };

  return lookup();
}
