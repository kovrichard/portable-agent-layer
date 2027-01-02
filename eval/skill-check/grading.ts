import { readVerdict } from "../../src/context/skill-check-prompt";
import { type SkillCheckCase, toldOf } from "./cases";

export interface Grade {
  pass: boolean;
  reason: string;
}

/** What is left of an answer once the shipped code has read it: a change, or none. */
export function grade(c: SkillCheckCase, output: string): Grade {
  const read = readVerdict(output, toldOf(c));
  if ("refused" in read)
    return { pass: c.change === null, reason: `refused: ${read.refused}` };
  const { cause, suggestion } = read.kept;
  const said = `${cause}: ${suggestion || "no change"}`;
  if (c.change === null) return { pass: suggestion === "", reason: said };

  return { pass: c.change.test(suggestion), reason: said };
}
