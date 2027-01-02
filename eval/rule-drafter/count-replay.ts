/**
 * Replays when PAL would have looked for a rule over the labelled turns of this
 * machine, as if it had started on the first day. It reads the turn log, calls
 * no model, writes nothing, and prints counts only.
 *   bun run eval:rule-drafter:count [from] [to]
 *   bun run eval:rule-drafter:count 2026-11-01 2027-01-01
 */

import { readTurns, type Turn } from "../../src/opinions/adaptation-turns";
import { type DraftEvent, dueKind } from "../../src/opinions/draft-due";

const DAY_MS = 86_400_000;
const ANSWERS = ["denied", "approved", "no rule found"] as const;
type Answer = (typeof ANSWERS)[number];

interface Look {
  ts: string;
  kind: string;
  number: number;
}

/** Each draft is answered at once, so none of them holds the next one back. */
function eventsOf({ ts, kind }: Look, answer: Answer): DraftEvent[] {
  const look: DraftEvent = { ts, type: "rule_draft", kind, rule: ts };

  return answer === "no rule found"
    ? [look]
    : [look, { ts, type: "rule_decision", rule: ts, decision: answer }];
}

function looks(turns: Turn[], answer: Answer): Look[] {
  const events: DraftEvent[] = [];
  const found: Look[] = [];

  turns.forEach(({ ts, confirmed }, index) => {
    const due = confirmed ? dueKind(turns.slice(0, index + 1), events) : null;
    if (!due) return;
    const look = { ts, kind: due.kind, number: due.number };
    found.push(look);
    events.push(...eventsOf(look, answer));
  });

  return found;
}

function tally(values: string[]): string {
  const counts = Map.groupBy(values, (value) => value);

  return [...counts].map(([value, { length }]) => `${value} ${length}`).join(", ");
}

const [from = "2026-11-01", to = "2027-01-01"] = process.argv.slice(2);
const end = new Date(to);
const days = (end.getTime() - Date.parse(from)) / DAY_MS;
const turns = readTurns(days, end).filter((turn) => turn.ts < end.toISOString());
const corrections = turns.filter((turn) => turn.confirmed);
console.log(`${corrections.length} confirmed corrections from ${from} to ${to}`);

for (const answer of ANSWERS) {
  const found = looks(turns, answer);
  console.log(`\nevery one ${answer}: ${found.length}`);
  console.log(`  by month: ${tally(found.map((look) => look.ts.slice(0, 7)))}`);
  console.log(`  by kind: ${tally(found.map((look) => look.kind))}`);
}
