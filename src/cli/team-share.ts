/**
 * pal cli team preview — the share rules run over past events in shadow:
 * what the team would get, per rule and project, and any credential in it.
 */

import { EVENT_FIELDS, type EventType } from "../bronze/event-fields";
import type { LoggedEvent } from "../bronze/events";
import { originRemoteFromConfig } from "../core/remote";
import { raw as readSettings } from "../core/settings";
import { type ShareSettings, shareSettingsOf } from "../core/share-rules";
import { readAllProjects } from "../progress/projects";
import { shareCandidates } from "../silver/share-candidates";
import { shareTexts } from "../silver/share-texts";
import {
  type PreviewEvent,
  previewShare,
  type SharePreview,
} from "../team/share-preview";
import { leaf, UsageError } from "../tools/lib/command";

const DAY_MS = 86_400_000;
const SAMPLE = 10;

const textOrNull = (value: unknown) => (typeof value === "string" ? value : null);

/** A ticket's own project: older ticket events carry the folder's in `project`. */
const projectOfEvent = (e: LoggedEvent) =>
  (e.type === "ticket" ? textOrNull(e.iscProject) : null) ?? textOrNull(e.project);

export function previewEvent(e: LoggedEvent): PreviewEvent {
  const names = EVENT_FIELDS[e.type as EventType] ?? [];

  return {
    id: e.id,
    ts: e.ts,
    type: e.type,
    project: projectOfEvent(e),
    fields: Object.fromEntries(names.map((name) => [name, e[name]])),
  };
}

const ownerGlob = (remote: string | null) =>
  remote ? remote.replace(/\/[^/]+$/, "/*") : "github.com/<org>/*";

/** Says what a share rule is and gives one to run, for this folder's owner when it has a remote. */
export function noShareRulesHelp(dir = process.cwd()): string {
  const rule = JSON.stringify([
    { remote: ownerGlob(originRemoteFromConfig(dir)), events: ["ticket"] },
  ]);

  return [
    "No share rules on this machine, so nothing is shared.",
    "A rule names the repositories whose tickets the team sees, by git remote; * matches within one path part:",
    `  pal cli settings set team.share '${rule}'`,
    "Then pal cli team share preview shows what it would share, and pal cli team share enable turns it on.",
  ].join("\n");
}

export function remotes(): (project: string) => string | null {
  const byName = new Map(readAllProjects().map((p) => [p.name, p.remote ?? null]));

  return (project) => byName.get(project) ?? null;
}

const counted = (counts: Map<string, number>) =>
  [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, n]) => `${name} (${n})`)
    .join(", ");

function ruleLabel(settings: ShareSettings, i: number): string {
  const rule = settings.share[i];
  const what = rule.remote ? `remote ${rule.remote}` : `project ${rule.project}`;

  return `Rule ${i + 1}, ${what}`;
}

function printPreview(p: SharePreview, settings: ShareSettings, days: number): void {
  console.log(`Shadow preview of the last ${days} days: nothing uploads.`);

  for (const [i, n] of p.perRule.entries())
    console.log(`  ${ruleLabel(settings, i)}: ${n} event(s)`);

  const byProject = new Map<string, number>();

  for (const { event } of p.shared)
    byProject.set(String(event.project), (byProject.get(String(event.project)) ?? 0) + 1);

  console.log(`Would share ${p.shared.length} event(s): ${counted(byProject) || "none"}`);
  console.log(`Withheld: ${counted(p.withheld) || "nothing"}`);
  console.log(
    p.secrets.length
      ? `Credentials found in ${p.secrets.length} event(s); they would be refused:`
      : "Credentials found: none"
  );

  for (const s of p.secrets)
    console.log(`  ${s.id} (${s.project}): ${s.kinds.join(", ")}`);

  const holdsSecret = new Set(p.secrets.map((s) => s.id));

  for (const line of p.shared.slice(-SAMPLE)) {
    const shown = holdsSecret.has(line.event.id)
      ? "(holds a credential; not shown)"
      : line.text.slice(0, 120);
    console.log(
      `  ${line.event.ts.slice(0, 10)} ${line.event.type} ${line.event.project}: ${shown}`
    );
  }
}

export const previewLeaf = leaf({
  summary: "Show what your share rules would give the team, in shadow; nothing uploads",
  details:
    "Rules live in settings.json under team.share and team.never; sharing is default deny. Only ticket, decision and project events can be shared.",
  options: {
    days: {
      type: "string",
      value: "<n>",
      description: "How far back to look (default 30)",
    },
  },
  run: ({ values }) => {
    const days = Number(values.days ?? 30);
    if (!Number.isInteger(days) || days < 1)
      throw new UsageError("--days takes a whole number of days");
    showPreview(days);
  },
});

/** Prints what the rules would give the team over the last `days` days. */
export function showPreview(days: number): void {
  const settings = shareSettingsOf(readSettings().team);
  if (settings.share.length === 0) {
    console.log(noShareRulesHelp());

    return;
  }

  const since = new Date(Date.now() - days * DAY_MS);
  const logged = shareCandidates(since);
  const texts = shareTexts(since);
  const events = logged.map(previewEvent);
  printPreview(
    previewShare(events, (id) => texts.get(id) ?? "", remotes(), settings),
    settings,
    days
  );
  const stamped = logged.filter((e) => e.share === true).length;
  console.log(
    `Stamped for the team when written: ${stamped} (advisory; only tickets upload, once sharing is on)`
  );
}
