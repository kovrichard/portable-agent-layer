import type { AdaptationRule, DraftInput } from "../../src/opinions/adaptation-rules";
import { saveRule } from "../../src/opinions/rule-log";

export const draftInput = (over: Partial<DraftInput> = {}): DraftInput => ({
  when: "Reporting a result",
  steering: "Quote the evidence.",
  kind: "unverified-claim",
  evidence: [],
  draftedFrom: { cited: 12, shown: 20 },
  ...over,
});

let saved = 0;

/** A draft as PAL would have written it at that time. */
export function draftWaitingSince(createdAt: string): AdaptationRule {
  saved += 1;
  const rule: AdaptationRule = {
    ...draftInput(),
    id: `waiting${saved}`,
    status: "draft",
    createdAt,
  };
  saveRule(rule);

  return rule;
}

/** A rule with a trigger, which only an earlier PAL drafted: approved unless `over` says otherwise. */
export function earlierRule(over: Partial<AdaptationRule> = {}): AdaptationRule {
  saved += 1;
  const rule: AdaptationRule = {
    id: `earlier${saved}`,
    when: "Claiming tests pass",
    trigger: { side: "reply", pattern: "tests? pass" },
    steering: "Show the test output.",
    evidence: [],
    status: "approved",
    createdAt: "2026-10-01T10:00:00.000Z",
    ...over,
  };
  saveRule(rule);

  return rule;
}
