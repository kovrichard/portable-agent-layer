/** The detached child the stop hook starts to check the skills whose work is over. */

import { checkSkillUses } from "../../context/skill-check";
import { logError } from "../../core/log";
import { canInfer } from "../../inference/inference";

if (process.argv[2] === "--run") {
  try {
    if (canInfer()) await checkSkillUses();
  } catch (err) {
    logError("skill-check", err);
  }

  process.exit(0);
}
