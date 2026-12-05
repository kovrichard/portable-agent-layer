import type { LoggedEvent } from "../bronze/events";
import { eventsFrom, eventsOfTypeTable } from "./events-of-type";

export const honeytokenTrailTable = eventsOfTypeTable({
  name: "honeytoken-trail",
  summary: "Every decoy planted or removed, and every tool call that touched one",
  type: ["honeytoken_planted", "honeytoken_removed", "honeytoken_touched"],
  kept: ["machine", "session", "kind", "canaryId", "kept", "tool", "how"],
});

export const honeytokenTrail = (): LoggedEvent[] =>
  eventsFrom(honeytokenTrailTable, new Date(0));
