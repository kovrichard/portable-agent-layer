/** Collects dyepack hits into bronze: each use of a stolen decoy becomes one honeytoken_triggered event. */

import { appendEvent } from "../bronze/events";
import { honeytokenHits } from "../silver/honeytoken-hits";
import { call, dyepackConnection, type Fetch } from "./dyepack";

interface Hit {
  id: string;
  ts: string;
  kind: string;
  canaryId: string;
  credentialPresented: boolean;
  ip: string;
  country: string;
  userAgent: string;
}

interface HitPage {
  hits: Hit[];
  cursor: string | null;
}

async function allHits(
  fetcher: Fetch,
  host: string,
  clientToken: string
): Promise<Hit[]> {
  const hits: Hit[] = [];
  let cursor: string | null = null;

  do {
    const query: string = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
    const page: HitPage = await call<HitPage>(
      fetcher,
      `https://${host}/v1/hits${query}`,
      {
        headers: { authorization: `Bearer ${clientToken}` },
      }
    );
    hits.push(...page.hits);
    cursor = page.cursor;
  } while (cursor);

  return hits;
}

const collectedHitIds = () => new Set(honeytokenHits().map((e) => e.hitId));

function recordHit(hit: Hit): void {
  appendEvent("honeytoken_triggered", {
    hitId: hit.id,
    hitTs: hit.ts,
    kind: hit.kind,
    canaryId: hit.canaryId,
    credentialPresented: hit.credentialPresented,
    ip: hit.ip,
    country: hit.country,
    userAgent: hit.userAgent,
  });
}

/** Pulls every hit the dyepack host holds for this install and records the ones bronze does not have yet. */
export async function collectDyepackHits(fetcher: Fetch = fetch): Promise<Hit[] | null> {
  const connection = dyepackConnection();
  if (!connection) return null;

  const known = collectedHitIds();
  const fresh = (await allHits(fetcher, connection.host, connection.clientToken)).filter(
    (hit) => !known.has(hit.id)
  );

  for (const hit of fresh) recordHit(hit);

  return fresh;
}
