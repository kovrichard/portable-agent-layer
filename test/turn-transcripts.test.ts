import { describe, expect, test } from "bun:test";
import type { TranscriptAgent } from "../src/bronze/transcript-preserve";
import { preserveTranscriptsAfterTurn } from "../src/hooks/lib/turn-transcripts";

function sweepsStartedFor(agent: string): TranscriptAgent[][] {
  const started: TranscriptAgent[][] = [];
  preserveTranscriptsAfterTurn(agent as never, (agents) => started.push(agents));

  return started;
}

describe("preserveTranscriptsAfterTurn", () => {
  test("starts a Cursor-only copy after every Cursor turn", () => {
    expect(sweepsStartedFor("cursor")).toEqual([["cursor"]]);
  });

  test.each(["claude", "codex", "copilot"])(
    "leaves %s to its session-end hook",
    (agent) => {
      expect(sweepsStartedFor(agent)).toEqual([]);
    }
  );
});
