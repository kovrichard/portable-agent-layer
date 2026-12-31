/**
 * The name a member goes by in the team, so shared work shows who did it. A
 * member states their own name as a team event; the newest one counts. The
 * PIN an admin checks at approve vouches for the person behind it.
 */

import { MEMBER_NAMED } from "../bronze/team-streams";
import { identity } from "../core/settings";
import { appendTeamEvent, teamEvents } from "./team-bronze";

const LONGEST_NAME = 60;

const INSTALL_DEFAULT_NAME = "User";

export class MemberNameError extends Error {}

interface Where {
  team: string;
  member: string;
}

function cleanName(raw: string): string {
  const name = raw.trim().replaceAll(/\s+/g, " ");
  if (!name) throw new MemberNameError("A name for the team is empty");

  if (name.length > LONGEST_NAME)
    throw new MemberNameError(
      `A name for the team is longer than ${LONGEST_NAME} characters`
    );

  return name;
}

/** Every member's newest name, by member id. */
export function memberNames(home: string, team: string): Map<string, string> {
  const names = new Map<string, string>();

  for (const event of teamEvents(home, team, [MEMBER_NAMED])) {
    const name = event.fields.name;
    if (typeof name === "string") names.set(event.member, name);
  }

  return names;
}

/** Records the name this member goes by; it reaches the team at the next sync. */
export function nameMember(home: string, where: Where, raw: string): string {
  const name = cleanName(raw);
  appendTeamEvent(home, where, MEMBER_NAMED, { name });

  return name;
}

/** The name PAL already knows for this person, unless it is still the install default. */
function knownName(): string | null {
  const name = identity().principal.name.trim();

  return name && name !== INSTALL_DEFAULT_NAME ? name : null;
}

/**
 * Names a member who has no name in the team yet: asks at a terminal, offering
 * the name PAL knows, or takes that name as it is when nobody can answer.
 * Null when the member already has a name or none could be found.
 */
export async function ensureMemberName(
  home: string,
  where: Where,
  ask: ((question: string) => Promise<string>) | null
): Promise<string | null> {
  if (memberNames(home, where.team).has(where.member)) return null;
  const known = knownName();

  if (!ask) return known ? nameMember(home, where, known) : null;
  const offered = known ? ` [${known}]` : "";
  const answer = (await ask(`Your name for the team${offered}: `)).trim();
  const chosen = answer || known;

  return chosen ? nameMember(home, where, chosen) : null;
}
