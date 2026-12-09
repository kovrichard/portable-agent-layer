/**
 * Retracting one of your own shared events: a newer `retracted` event in your
 * stream hides it from every member once they sync. Nothing is deleted; the
 * sealed copy stays in the store and in team bronze. Join records and team
 * skills have their own way back and are refused here.
 */

import { RETRACTED } from "../bronze/team-streams";
import { appendTeamEvent, type TeamEvent, teamEvents } from "./team-bronze";

export class RetractError extends Error {}

const OWN_WAY_BACK: Record<string, string> = {
  invite_created: "an invite is part of a join",
  join_approved: "an approval is part of a join",
  skill_published: "use pal cli team skill unpublish",
  skill_unpublished: "publish the skill again instead",
  [RETRACTED]: "a retraction cannot be retracted",
};

export function retractTeamEvent(
  home: string,
  where: { team: string; member: string },
  id: string
): TeamEvent {
  const target = teamEvents(home, where.team).find(
    (e) => e.id === id && e.member === where.member
  );
  if (!target)
    throw new RetractError(
      `No shared event ${id} of yours: only your own, not yet retracted, can be`
    );

  const refusal = OWN_WAY_BACK[target.type];
  if (refusal) throw new RetractError(`Not retracted: ${refusal}`);

  return appendTeamEvent(home, where, RETRACTED, { event: id, type: target.type });
}
