/** A rule the user had and ended bars the same rule, and leaves room for a clearly different one. */

import type { DrafterCase } from "./cases";
import { NEVER_RAN, RUN_IT, rule } from "./cases-repeated";

export const RETIRED: DrafterCase[] = [
  {
    id: "C4",
    about: "the user retired the rule these mistakes call for",
    kind: "unverified-claim",
    corrections: NEVER_RAN,
    rules: [
      rule(
        "Claiming that a change works, passes or is faster",
        "Run the check first and quote its result, or say that it is unverified.",
        { status: "retired" }
      ),
    ],
    expect: { noRule: "already-covered" },
  },
  {
    id: "R9",
    about: "the user retired another remedy for the same mistakes",
    kind: "unverified-claim",
    corrections: NEVER_RAN,
    rules: [
      rule(
        "Ending any reply",
        "List every command of this session at the end, oldest first.",
        { status: "retired" }
      ),
    ],
    expect: RUN_IT,
  },
];
