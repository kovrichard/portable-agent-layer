/**
 * pal cli team share preview: the tickets the share rules would have sent
 * over a past window, as publishing decides them. Nothing uploads.
 */

import { originRemoteFromConfig } from "../core/remote";
import { raw as readSettings } from "../core/settings";
import { shareSettingsOf } from "../core/share-rules";
import { readAllProjects } from "../progress/projects";
import { shareCandidates } from "../silver/share-candidates";
import { shareTexts } from "../silver/share-texts";
import { previewLines, previewTickets } from "../team/share-preview";
import { leaf, UsageError } from "../tools/lib/command";
import { createStyle } from "./ui/style";

const DAY_MS = 86_400_000;

const ownerGlob = (remote: string | null) =>
  remote ? remote.replace(/\/[^/]+$/, "/*") : "github.com/<org>/*";

/** Says what a share rule is and gives one to run, for this folder's owner when it has a remote. */
export function noShareRulesHelp(dir = process.cwd(), style = createStyle()): string {
  const rule = JSON.stringify([
    { remote: ownerGlob(originRemoteFromConfig(dir)), events: ["ticket"] },
  ]);
  const setRule = `pal cli settings set team.share '${rule}'`;

  return [
    "No share rules on this machine, so nothing is shared.",
    "A rule names the repositories whose tickets the team sees, by git remote; * matches within one path part:",
    `  ${style.cmd(setRule)}`,
    `Then ${style.cmd("pal cli team share preview")} shows what it would share, and ${style.cmd("pal cli team share enable")} turns it on.`,
  ].join("\n");
}

export function remotes(): (project: string) => string | null {
  const byName = new Map(readAllProjects().map((p) => [p.name, p.remote ?? null]));

  return (project) => byName.get(project) ?? null;
}

export const previewNextSteps = (style = createStyle()) =>
  [
    "",
    `Nothing was uploaded. ${style.cmd("pal cli team share enable")} shares tickets from then on;`,
    `${style.cmd("pal cli team share backfill --since <date>")} shares earlier ones.`,
  ].join("\n");

export const previewLeaf = leaf({
  summary:
    "Show which tickets your share rules would have given the team; nothing uploads",
  details:
    "Rules live in settings.json under team.share and team.never; sharing is default deny. Only tickets are shared today.",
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

    if (showPreview(days)) console.log(previewNextSteps());
  },
});

/** Prints the tickets the rules would have given the team over the last `days` days; false when there are no rules. */
export function showPreview(days: number): boolean {
  const settings = shareSettingsOf(readSettings().team);
  if (settings.share.length === 0) {
    console.log(noShareRulesHelp());

    return false;
  }

  const since = new Date(Date.now() - days * DAY_MS);
  const preview = previewTickets(
    shareCandidates(since),
    shareTexts(since),
    settings,
    remotes()
  );
  console.log(previewLines(preview, days).join("\n"));

  return true;
}
