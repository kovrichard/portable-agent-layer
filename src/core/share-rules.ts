/**
 * Which personal events the team gets, decided without reading their text:
 * default deny, a rule names the event's repository (by remote glob) or its
 * project, and a `never` entry or a type outside the shareable three wins
 * over every rule. The write-time stamp and `team preview` share this code.
 */

const SHAREABLE = ["ticket", "decision", "project"] as const;

export const isShareableType = (type: string) =>
  (SHAREABLE as readonly string[]).includes(type);

interface ShareRule {
  remote?: string;
  project?: string;
  events?: string[];
}

export interface ShareSettings {
  share: ShareRule[];
  never: string[];
}

export interface ShareCandidate {
  type: string;
  project: string | null;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const strings = (v: unknown): string[] | undefined =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : undefined;

function ruleOf(raw: unknown): ShareRule | null {
  if (!isRecord(raw)) return null;

  const rule: ShareRule = {
    remote: typeof raw.remote === "string" ? raw.remote.toLowerCase() : undefined,
    project: typeof raw.project === "string" ? raw.project : undefined,
    events: strings(raw.events),
  };

  return rule.remote || rule.project ? rule : null;
}

/** The `team` block of settings.json as share settings; anything malformed shares nothing. */
export function shareSettingsOf(team: unknown): ShareSettings {
  const block = isRecord(team) ? team : {};
  const share = Array.isArray(block.share) ? block.share : [];
  const never = Array.isArray(block.never) ? block.never : [];

  return {
    share: share.map(ruleOf).filter((r): r is ShareRule => r !== null),
    never: never.flatMap((n) =>
      isRecord(n) && typeof n.project === "string" ? [n.project] : []
    ),
  };
}

function globMatches(glob: string, value: string): boolean {
  const pattern = glob
    .split("**")
    .map((part) =>
      part
        .split("*")
        .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
        .join("[^/]*")
    )
    .join(".*");

  return new RegExp(`^${pattern}$`).test(value);
}

function ruleMatches(
  rule: ShareRule,
  event: ShareCandidate,
  remote: string | null
): boolean {
  const types = rule.events ?? [...SHAREABLE];
  if (!types.includes(event.type)) return false;

  if (rule.project && rule.project === event.project) return true;

  return Boolean(rule.remote && remote && globMatches(rule.remote, remote));
}

/** The index of the first rule that shares this event, or null when nothing does. */
export function sharingRule(
  event: ShareCandidate,
  remote: string | null,
  settings: ShareSettings
): number | null {
  if (
    !isShareableType(event.type) ||
    !event.project ||
    settings.never.includes(event.project)
  )
    return null;

  const index = settings.share.findIndex((rule) => ruleMatches(rule, event, remote));

  return index === -1 ? null : index;
}
