/** pal cli team name, and the name step team create and team sync run. */

import { palHome } from "../core/paths";
import { readTeamConfig } from "../team/config";
import { can } from "../team/log-rules";
import { ensureMemberName, memberNames, nameMember } from "../team/member-names";
import { currentLog, myIdentity } from "../team/membership";
import { leaf, UsageError } from "../tools/lib/command";
import { askLine, terminalAsker } from "./ask-line";
import { asUsage } from "./team-errors";

const NAME_HINT = "Set the name your team sees you by: pal cli team name <name>";

interface Here {
  team: string;
  member: string;
  canWrite: boolean;
}

async function whereIAm(): Promise<Here | null> {
  if (!readTeamConfig(palHome())) return null;
  const [log, me] = await Promise.all([currentLog(palHome()), myIdentity(palHome())]);

  return {
    team: log.team,
    member: me.member,
    canWrite: can(log.state, me.member, "write"),
  };
}

/** Gives a member without a name one: asked at a terminal, else the name PAL knows, else a hint. */
export async function ensureNameHere(): Promise<boolean> {
  const where = await asUsage(whereIAm);
  if (!where?.canWrite) return false;
  const ask = terminalAsker().interactive ? askLine : null;
  const named = await asUsage(() => ensureMemberName(palHome(), where, ask));
  if (named) console.log(`You appear in the team as ${named}`);
  else if (!memberNames(palHome(), where.team).has(where.member))
    console.error(NAME_HINT);

  return named !== null;
}

export const nameLeaf = leaf({
  summary: "Show or set the name your team sees you by",
  details:
    "The name travels with your team events, so shared tickets and skills show who made them. Team create and team sync ask for it once.",
  args: "[name...]",
  run: async ({ positionals }) => {
    const where = await asUsage(whereIAm);
    if (!where) throw new UsageError("This machine is in no team");
    const typed = positionals.join(" ");

    if (typed && !where.canWrite)
      throw new UsageError("Your role cannot write, so the team would never see a name");

    if (typed) {
      const name = await asUsage(async () => nameMember(palHome(), where, typed));
      console.log(
        `You appear in the team as ${name}; members see it after their next team sync`
      );

      return;
    }

    const current = memberNames(palHome(), where.team).get(where.member);
    console.log(
      current
        ? `You appear in the team as ${current}`
        : "No name yet: pal cli team name <name>"
    );
  },
});
