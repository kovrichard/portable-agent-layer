/**
 * pal cli team share — turns publishing tickets to the team on and off. The
 * rules stay in this machine's settings; turning it on is a bronze event, so it
 * follows the person to every machine they sync.
 */

import { appendEvent } from "../bronze/events";
import { palHome } from "../core/paths";
import { raw as readSettings } from "../core/settings";
import { shareSettingsOf } from "../core/share-rules";
import { parseIscs, withByline } from "../progress/isc-line";
import { readProject } from "../progress/projects";
import { duplicateTickets } from "../progress/ticket-duplicates";
import { shortTicketIds } from "../progress/ticket-ids";
import { teamShareSwitches } from "../silver/team-share";
import { readTeamConfig } from "../team/config";
import {
  type Published,
  publishedTicketEvents,
  publishingSince,
  publishTickets,
} from "../team/team-tickets";
import { group, leaf, UsageError } from "../tools/lib/command";
import { askLine, terminalAsker } from "./ask-line";
import { noShareRulesHelp, previewLeaf, remotes, showPreview } from "./team-share";

const PREVIEW_DAYS = 30;

interface Here {
  team: string;
  member: string;
}

function here(): Here {
  const config = readTeamConfig(palHome());
  if (!config) throw new UsageError("This machine is in no team");

  if (!config.member)
    throw new UsageError(
      "Run pal cli team sync once first, so this machine knows your member id"
    );

  return { team: config.team, member: config.member };
}

const settings = () => shareSettingsOf(readSettings().team);

const ruleText = (rule: { remote?: string; project?: string }) =>
  rule.remote ? `remote ${rule.remote}` : `project ${rule.project}`;

const sinceFor = (team: string) => publishingSince(teamShareSwitches(), team);

/** A yes typed at a terminal by the person: an agent cannot answer it, and no flag skips it. */
async function personSaysYes(question: string): Promise<boolean> {
  if (!terminalAsker().interactive)
    throw new UsageError("This asks you in a terminal; run it there yourself");

  return /^y(es)?$/i.test((await askLine(question)).trim());
}

function printPublished({ published, refused }: Published): void {
  if (published > 0) console.log(`Shared ${published} ticket event(s) with the team`);

  if (refused > 0)
    console.error(`${refused} ticket event(s) held a credential and stayed here`);
}

/** Copies the tickets due since sharing was turned on; team sync runs it before it uploads. */
export function publishHere(): void {
  const config = readTeamConfig(palHome());
  if (!config?.member) return;
  const since = sinceFor(config.team);
  if (!since) return;
  const where = { team: config.team, member: config.member };
  printPublished(publishTickets(palHome(), where, since, settings(), remotes()));
}

const statusLeaf = leaf({
  summary: "Show the share rules, whether tickets go to the team, and how many have",
  run: () => {
    const where = here();
    const since = sinceFor(where.team);
    const rules = settings();
    console.log(
      since
        ? `Sharing tickets with the team since ${since.toISOString()}`
        : "Not sharing: pal cli team share enable"
    );
    console.log(
      `Rules on this machine: ${rules.share.length}, never: ${rules.never.length}`
    );

    for (const [i, rule] of rules.share.entries())
      console.log(`  ${i + 1}. ${ruleText(rule)}`);

    if (rules.share.length === 0) console.log(noShareRulesHelp());

    console.log(
      `Ticket events you have shared: ${publishedTicketEvents(palHome(), where).size}`
    );
    console.log("Rules are per machine: settings do not travel with personal sync.");
  },
});

const enableLeaf = leaf({
  summary: "Start sharing tickets the rules name, from now on; asks you in a terminal",
  run: async () => {
    const where = here();

    if (settings().share.length === 0) throw new UsageError(noShareRulesHelp());
    showPreview(PREVIEW_DAYS);
    const yes = await personSaysYes(
      "Share the tickets these rules name with the team from now on? (y/N) "
    );

    if (!yes) {
      console.log("Sharing stays off");

      return;
    }

    appendEvent("team_share", { team: where.team, action: "enabled" });
    console.log("Sharing tickets from now on; they go up at each team sync");
  },
});

const disableLeaf = leaf({
  summary: "Stop sharing new tickets; what was shared stays, and team retract hides it",
  run: () => {
    const where = here();
    appendEvent("team_share", { team: where.team, action: "disabled" });
    console.log("Stopped sharing tickets; nothing already shared was withdrawn");
  },
});

const backfillLeaf = leaf({
  summary:
    "Share tickets the rules name from before sharing was turned on; asks you in a terminal",
  options: {
    since: {
      type: "string",
      value: "<date>",
      description: "The earliest day to share, e.g. 2026-12-01",
    },
  },
  run: async ({ values }) => {
    const where = here();
    const since = new Date(values.since ?? "");
    if (Number.isNaN(since.getTime()))
      throw new UsageError("Pass --since <date>, e.g. 2026-12-01");

    if (!sinceFor(where.team))
      throw new UsageError("Sharing is off: pal cli team share enable");
    const days = Math.max(1, Math.ceil((Date.now() - since.getTime()) / 86_400_000));
    showPreview(days);
    const yes = await personSaysYes(
      `Share the tickets since ${values.since} with the team? (y/N) `
    );

    if (!yes) {
      console.log("Nothing was shared");

      return;
    }

    appendEvent("team_share", {
      team: where.team,
      action: "backfill",
      since: values.since,
    });
    printPublished(publishTickets(palHome(), where, since, settings(), remotes()));
  },
});

const mergeHint = (project: string) => [
  "Merge one in two steps:",
  `  pal cli project edit-isc ${project} <keep> "<both texts>"`,
  `  pal cli project retire-isc ${project} <drop> --by <keep>`,
];

const duplicatesLeaf = leaf({
  summary:
    "List open tickets of a project that likely say the same thing; merging stays yours",
  args: "<project>",
  run: ({ positionals }) => {
    const [name = ""] = positionals;
    const project = readProject(name);
    if (!project) throw new UsageError(`No project ${name}`);
    const tickets = [
      ...parseIscs(project.criteria ?? ""),
      ...parseIscs(project.changelog ?? ""),
    ];
    const shown = shortTicketIds(tickets.map((t) => t.id));
    const byId = new Map(tickets.map((t) => [t.id, t]));
    const line = (id: string) => {
      const isc = byId.get(id);
      const label = `  ISC-${shown.get(id) ?? id} ${isc?.title ?? isc?.text.slice(0, 80)}`;

      return withByline(label, project.ticketBylines?.[id]);
    };
    const pairs = duplicateTickets(tickets);

    if (pairs.length === 0) {
      console.log(`No likely duplicates among the open tickets of ${name}`);

      return;
    }

    for (const { keep, drop, why } of pairs) {
      console.log(
        `ISC-${shown.get(keep) ?? keep} and ISC-${shown.get(drop) ?? drop}: ${why}`
      );
      console.log(line(keep));
      console.log(line(drop));
    }

    for (const hint of mergeHint(name)) console.log(hint);
  },
});

export const shareCommand = group({
  summary: "Share tickets with the team: rules in settings, turned on and off here",
  commands: {
    status: statusLeaf,
    preview: previewLeaf,
    enable: enableLeaf,
    disable: disableLeaf,
    backfill: backfillLeaf,
    duplicates: duplicatesLeaf,
  },
});
