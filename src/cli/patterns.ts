import { localDay } from "../core/wall-clock";
import { userActivity } from "../silver/project-activity";
import { leaf } from "../tools/lib/command";
import { projectActivity } from "../tools/lib/patterns/activity";
import { contextSwitches, dayShape } from "../tools/lib/patterns/days";
import { focusBlocks } from "../tools/lib/patterns/focus";
import { projectProfiles } from "../tools/lib/patterns/profiles";
import {
  daysLines,
  focusLines,
  momentumLines,
  projectsLines,
} from "../tools/lib/patterns/render";
import { currentSprint, quietAfterBurst } from "../tools/lib/patterns/sprint";

function printPatterns(): undefined {
  const activity = projectActivity(userActivity());
  console.log("\n  PAL Patterns");
  const lines = [
    ...momentumLines(currentSprint(activity), quietAfterBurst(activity, localDay())),
    ...daysLines(dayShape(activity), contextSwitches(activity)),
    ...focusLines(focusBlocks(activity)),
    ...projectsLines(projectProfiles(activity)),
  ];

  for (const line of lines) console.log(line);
}

export const patternsCommand = leaf({
  summary: "How you work across projects, read from the event log",
  run: () => printPatterns(),
});
