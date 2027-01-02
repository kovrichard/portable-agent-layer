import { appendEvent, readTree } from "../../src/progress/progress-tree";
import { closeStaleItems } from "../../src/progress/stale-items";

export const SCOPE = "pal";
const FIRST_DAY = Date.parse("2026-10-01T00:00:00Z");
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/** Day 0 is 2026-10-01; work happens at 10:00 unless a test says otherwise. */
export function on(day: number, hour = 10): Date {
  return new Date(FIRST_DAY + day * DAY_MS + hour * HOUR_MS);
}

interface Where {
  scope?: string;
  session?: string;
}

/** Each node is worked on by a session of its own, unless a test names one. */
export function record<T extends Parameters<typeof appendEvent>[2]>(
  when: Date,
  node: string,
  type: T,
  payload: Parameters<typeof appendEvent<T>>[3],
  { scope = SCOPE, session = `session-${node}` }: Where = {}
): void {
  appendEvent(scope, node, type, payload, undefined, when, session);
}

export function open(
  when: Date,
  node: string,
  parent: string | null = null,
  where: Where = {}
): void {
  record(when, node, "open", { title: `Item ${node}`, parent }, where);
}

/** Work on one other item on each of the days, which makes them worked days of the project. */
export function projectWorkedOn(days: number[], scope = SCOPE): void {
  const node = `busy-${scope}`;
  days.forEach((day, i) => {
    if (i === 0) open(on(day), node, null, { scope });
    else record(on(day), node, "stopped", { text: `day ${day}` }, { scope });
  });
}

/** 40 items nobody returned to in another project before day 0, which teach PAL its shortest limit, 5 worked days, and keep it there after one return. */
export function habitOfNotReturning(): void {
  for (let i = 0; i < 40; i++) open(on(-10), `left${i}`, null, { scope: "habits" });
  projectWorkedOn([-9, -8, -7, -6, -5, -4], "habits");
}

/** An item opened on day 0 in a project worked on for the 5 days after it, seen on day 5. */
export function leftAloneLongEnough(node = "x"): void {
  habitOfNotReturning();
  open(on(0), node);
  projectWorkedOn([1, 2, 3, 4, 5]);
}

export const closeOn = (day: number, hour = 14, session = "closer") =>
  closeStaleItems({ now: on(day, hour), session });

export const treeOf = (scope = SCOPE, session = "viewer") =>
  readTree(scope, undefined, session);

/** Whether an item is active or parked says only which session last held it, so both read as open here. */
export function statusOf(
  node: string,
  scope = SCOPE
): "open" | "waiting" | "done" | "stale" | undefined {
  const status = treeOf(scope).nodes.get(node)?.status;

  return status === "active" || status === "parked" ? "open" : status;
}
