/**
 * `team preview` in shadow: what the share rules would give the team from
 * past events, per rule and per project, the credentials in that text, and
 * what stays withheld. Nothing here uploads anything.
 */

import { type ShareSettings, sharingRule } from "../core/share-rules";
import { secretsIn } from "./secret-scan";

export interface PreviewEvent {
  id: string;
  ts: string;
  type: string;
  project: string | null;
  fields: Record<string, unknown>;
}

interface SharedLine {
  event: PreviewEvent;
  rule: number;
  text: string;
}

export interface SharePreview {
  perRule: number[];
  shared: SharedLine[];
  secrets: { id: string; project: string | null; kinds: string[] }[];
  withheld: Map<string, number>;
}

const NO_PROJECT = "(no project)";

export function previewShare(
  events: PreviewEvent[],
  textOf: (id: string) => string,
  remoteOf: (project: string) => string | null,
  settings: ShareSettings
): SharePreview {
  const preview: SharePreview = {
    perRule: settings.share.map(() => 0),
    shared: [],
    secrets: [],
    withheld: new Map(),
  };

  for (const event of events) {
    const remote = event.project ? remoteOf(event.project) : null;
    const rule = sharingRule(event, remote, settings);
    if (rule === null) {
      const key = event.project ?? NO_PROJECT;
      preview.withheld.set(key, (preview.withheld.get(key) ?? 0) + 1);
      continue;
    }

    const text = `${JSON.stringify(event.fields)} ${textOf(event.id)}`.trim();
    const kinds = secretsIn(text);
    if (kinds.length)
      preview.secrets.push({ id: event.id, project: event.project, kinds });

    preview.perRule[rule] += 1;
    preview.shared.push({ event, rule, text });
  }

  return preview;
}
