/** What the agent passes on about a rule draft, so the user meets it without looking for it. */

import { withoutReminderTags } from "../core/prompt-text";
import type { AdaptationRule } from "./adaptation-rules";

function drafted({ draftedFrom, kind }: AdaptationRule): string {
  return draftedFrom
    ? ` from ${draftedFrom.cited} of the user's newest ${draftedFrom.shown} ${kind} corrections`
    : "";
}

export function draftNudge(draft: AdaptationRule): string {
  const where = draft.project ? `in project ${draft.project} only` : "everywhere";

  return [
    "## Rule Draft Waiting",
    withoutReminderTags(
      `PAL drafted a rule${drafted(draft)}. It would apply ${where}: "${draft.when}: ${draft.steering}"`
    ),
    `Tell the user the rule, where it would apply and both answers: \`pal cli rule approve ${draft.id}\` or \`pal cli rule deny ${draft.id}\`. \`pal cli rule list\` shows the corrections behind it. The answer is the user's: run neither before they gave it.`,
  ].join("\n");
}
