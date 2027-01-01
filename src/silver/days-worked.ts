import { isHeadless } from "../bronze/channel";
import { localDay } from "../core/wall-clock";
import { sessionStartsSince } from "./session-starts";
import { measuredTurns } from "./turns";

/**
 * On how many later days the user wrote a message or opened a session. Session
 * starts count because nothing logs the messages once `interactionAwareness` is
 * off; what a headless run does shows no user.
 */
export function daysWorkedAfter(since: Date, now: Date): number {
  const starts = sessionStartsSince(since);
  const headless = new Set(
    starts.filter((e) => isHeadless(e.entrypoint, e.channel)).map((e) => e.session)
  );
  const days = [...starts, ...measuredTurns(since)]
    .filter((e) => e.ts > since.toISOString() && e.ts <= now.toISOString())
    .filter((e) => !headless.has(e.session))
    .map((e) => localDay(new Date(e.ts)));

  return new Set(days.filter((day) => day !== localDay(since))).size;
}
