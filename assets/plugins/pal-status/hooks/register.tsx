import type { EngineInterface, Register } from "claude-code";
import { atom, read, update } from "claude-code";

import type { Notice } from "../types";
import {
  COMMAND,
  feedbackNow,
  loadFeedback,
  onMessage,
  onReply,
  openPane,
  PANE,
  row,
  saveGiven,
} from "./feedback";
import { feedbackPane, feedbackRow } from "./feedback-view";

const notice = atom({ plugin: "pal-status", key: "notice" } as const, null as Notice);

const READ_HEALTH = ["sh", "-c", 'cat "$HOME/.pal/cache/health.json"'] as const;
const RECHECK_MS = 60_000;

let isSomebodyThere = false;

function noticeIn(text: string): Notice {
  try {
    const parsed = JSON.parse(text) as { notice?: unknown };

    return typeof parsed.notice === "string" && parsed.notice !== ""
      ? parsed.notice
      : null;
  } catch {
    return null;
  }
}

async function refresh($: EngineInterface): Promise<void> {
  const run = await $.process.run(READ_HEALTH);
  const current = run.exitCode === 0 ? noticeIn(run.stdout) : null;
  await update($, notice, () => current);
}

async function startFeedback($: EngineInterface): Promise<void> {
  await $.command.register({
    name: COMMAND,
    description: "PAL's open questions about its own work",
  });
  void loadFeedback($);
}

export const register: Register = (on) => {
  on("session.start", async ($, e, next) => {
    isSomebodyThere = e.isInteractive;
    await refresh($);
    $.clock.every(RECHECK_MS, () => refresh($));

    if (isSomebodyThere) await startFeedback($);

    return next(e);
  });

  on("turn.complete", async ($, e, next) => {
    await refresh($);

    if (isSomebodyThere && e.agentId === undefined) await onReply($, e.answer);

    return next(e);
  });

  on("session.end", async ($, e, next) => {
    await saveGiven($);

    return next(e);
  });

  on("prompt.submit", async ($, e, next) => {
    await onMessage($, e.origin.kind);

    return next(e);
  });

  on("command.run", { command: COMMAND }, async ($) => {
    await loadFeedback($);
    await openPane($);

    return { text: `Open questions: ${(await feedbackNow($)).open.length}` };
  });

  on("ui.render", { component: "Pane", requestId: PANE }, feedbackPane);

  on("ui.render", { component: "AbovePrompt" }, async ($, e, next) => {
    const { hasSurvey, isCollapsed, isWorking, view, bodyColumns } = e.props;
    row.isDrawn = false;
    const text = await read($, notice);

    if (hasSurvey) return next(e);

    if (text !== null) {
      const { Box, Text } = $.ui.resolve(e);

      return (
        <Box>
          <Text color="yellow">⚠ {text} — pal cli doctor</Text>
        </Box>
      );
    }

    if (isCollapsed || isWorking || view.agentId) return next(e);

    return (await feedbackRow($, e, bodyColumns)) ?? next(e);
  });
};
