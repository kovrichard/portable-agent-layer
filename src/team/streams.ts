/**
 * Team streams in the team store. Each writer machine uploads its new lines as
 * one sealed segment, `seg/<member>/<stream>/<seq>`, under a key derived from
 * the current team key for that exact place, and lists every segment's hash in
 * a manifest it signs. Readers take in only segments a current writer signed.
 */

import type { BlobStore } from "../sync/blob-store";
import { currentEpoch, epochKey, keyOutlivesReader } from "./epoch";
import type { Identity } from "./identity";
import { entryHash, type TeamLog } from "./log";
import { can, type Epoch } from "./log-rules";
import { sign, verifyAll } from "./pq";
import { deriveKey, open, seal, sha384Hex } from "./seal";
import {
  keepSealed,
  readStreamsState,
  type SegmentRef,
  type StreamsState,
  saveStreamsState,
} from "./streams-state";
import {
  appendLines,
  readLines,
  streamFile,
  streamId,
  type TeamEvent,
} from "./team-bronze";

type Bytes = Uint8Array<ArrayBuffer>;

const CONTEXT = "pal-team-manifest/v1";

export interface TeamContext {
  home: string;
  store: BlobStore;
  log: TeamLog;
  me: Identity;
}

export interface StreamsResult {
  pushed: number;
  pulled: number;
  rejected: string[];
  gaps: string[];
}

interface Manifest {
  v: 1;
  team: string;
  member: string;
  stream: string;
  counter: number;
  segments: SegmentRef[];
  head: { n: number; hash: string };
}

const segmentName = (member: string, stream: string, seq: number) =>
  `seg/${member}/${stream}/${String(seq).padStart(8, "0")}`;
const manifestName = (member: string, stream: string) =>
  `seg/${member}/${stream}/manifest`;
const segmentPlace = (team: string, member: string, stream: string, seg: SegmentRef) =>
  `pal-team-seg/v1|${team}|${member}|${stream}|${seg.seq}|${seg.eid}`;

const encoder = new TextEncoder();
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

async function segmentKey(ctx: TeamContext, epoch: Epoch, place: string): Promise<Bytes> {
  return deriveKey(
    await epochKey(ctx.store, ctx.log, ctx.me, epoch, ctx.home),
    ctx.log.team,
    place
  );
}

async function uploadSegment(
  ctx: TeamContext,
  stream: string,
  lines: string[],
  seq: number
) {
  const epoch = currentEpoch(ctx.log);
  const ref = { seq, eid: epoch.eid, hash: "" };
  const place = segmentPlace(ctx.log.team, ctx.me.member, stream, ref);
  const blob = await seal(
    await segmentKey(ctx, epoch, place),
    encoder.encode(lines.join("\n")),
    place
  );
  const name = segmentName(ctx.me.member, stream, seq);
  if (!(await ctx.store.put(name, blob, { ifAbsent: true })))
    throw new Error(
      `team store already holds ${name}: this machine's stream state is behind`
    );

  keepSealed(ctx.home, ctx.log.team, name, blob);

  return { ...ref, hash: sha384Hex(blob) };
}

async function uploadManifest(ctx: TeamContext, manifest: Manifest): Promise<void> {
  const text = JSON.stringify(manifest);
  const sig = sign(ctx.me.signing.secretKey, CONTEXT, encoder.encode(text));
  const signed = encoder.encode(JSON.stringify({ manifest: text, sig: b64(sig) }));
  const name = manifestName(manifest.member, manifest.stream);
  await ctx.store.put(name, signed);
  keepSealed(ctx.home, ctx.log.team, name, signed);
}

/** Why this machine's new lines stay here, or null when they may go up. */
function heldBack(ctx: TeamContext, count: number): string | null {
  if (!can(ctx.log.state, ctx.me.member, "write"))
    return `${count} line(s) of yours stay here: your role cannot write`;

  return keyOutlivesReader(ctx.log)
    ? `${count} line(s) of yours wait: a removed reader still holds the team key until someone who may rotate syncs`
    : null;
}

/**
 * Uploads this machine's lines written since the last sync as one segment.
 * The state is saved between segment and manifest, so a manifest that failed
 * goes up at the next sync: a manifest counter always equals its segment count.
 */
async function publish(
  ctx: TeamContext,
  state: StreamsState,
  result: StreamsResult
): Promise<number> {
  const stream = streamId(ctx.home, ctx.log.team);
  const lines = readLines(streamFile(ctx.home, ctx.log.team, ctx.me.member, stream));
  const fresh = lines.slice(state.pushed.lines);
  const why = fresh.length ? heldBack(ctx, fresh.length) : null;
  if (why) result.rejected.push(why);

  if (fresh.length && !why) {
    const seq = state.pushed.segments.length + 1;
    const ref = await uploadSegment(ctx, stream, fresh, seq);
    state.pushed = {
      ...state.pushed,
      lines: lines.length,
      segments: [...state.pushed.segments, ref],
    };
    saveStreamsState(ctx.home, ctx.log.team, state);
  }

  const { segments } = state.pushed;
  if (segments.length > state.pushed.counter) {
    await uploadManifest(ctx, {
      v: 1,
      team: ctx.log.team,
      member: ctx.me.member,
      stream,
      counter: segments.length,
      segments,
      head: ctx.log.head,
    });
    state.pushed.counter = segments.length;
  }

  return why ? 0 : fresh.length;
}

interface Received {
  name: string;
  bytes: Uint8Array;
  text: string;
  manifest: Manifest;
  sig: string;
}

function parseManifest(name: string, bytes: Uint8Array): Received | null {
  try {
    const outer = JSON.parse(new TextDecoder().decode(bytes)) as {
      manifest: string;
      sig: string;
    };
    const manifest = JSON.parse(outer.manifest) as Manifest;

    return { name, bytes, text: outer.manifest, manifest, sig: outer.sig };
  } catch {
    return null;
  }
}

const MANIFEST_NAME = /^seg\/[0-9a-f]{32}\/[0-9a-f]{32}\/manifest$/;

/** Every other stream's manifest; a name that is no member and stream id is refused unread, so it never reaches a path. */
async function fetchManifests(
  ctx: TeamContext,
  ownStream: string,
  result: StreamsResult
): Promise<Received[]> {
  const names = (await ctx.store.list("seg/")).filter(
    (n) => n.endsWith("/manifest") && n !== manifestName(ctx.me.member, ownStream)
  );
  const fetched: Received[] = [];

  for (const name of names) {
    if (!MANIFEST_NAME.test(name)) {
      result.rejected.push(`${name}: not a stream id`);
      continue;
    }

    const bytes = await ctx.store.get(name);
    const parsed = bytes ? parseManifest(name, bytes) : null;
    if (parsed) fetched.push(parsed);
  }

  return fetched;
}

/** Why a manifest is refused, or null when its signer may write and signed exactly this. */
function refusal(ctx: TeamContext, r: Received, verified: boolean, seenCounter: number) {
  const { manifest } = r;
  if (
    manifest.team !== ctx.log.team ||
    r.name !== manifestName(manifest.member, manifest.stream)
  )
    return "names another place";

  if (!can(ctx.log.state, manifest.member, "write")) return "not a writer";

  if (!verified) return "bad signature";

  if (manifest.counter < seenCounter) return "rolled back";

  if (!manifest.segments.every((s) => Number.isInteger(s.seq) && s.seq >= 1))
    return "lists a segment number that is not one";

  if (manifest.head.n > ctx.log.head.n) return "ahead of the log this machine verified";

  return entryHash(ctx.log, manifest.head.n) === manifest.head.hash
    ? null
    : "signed on a fork of the log";
}

/** One verdict per manifest; a signer who is no longer a member has no key to check against. */
function signatureChecks(ctx: TeamContext, received: Received[]): boolean[] {
  const signer = (r: Received) => ctx.log.state.members.get(r.manifest.member);
  const checkable = received.filter(signer);
  const verdicts = verifyAll(
    checkable.map((r) => ({
      publicKey: new Uint8Array(Buffer.from(signer(r)?.signingPublicKey ?? "", "base64")),
      context: CONTEXT,
      message: encoder.encode(r.text),
      signature: new Uint8Array(Buffer.from(r.sig, "base64")),
    }))
  );

  return received.map((r) => (signer(r) ? verdicts[checkable.indexOf(r)] : false));
}

function eventOf(line: string): TeamEvent | null {
  try {
    return JSON.parse(line) as TeamEvent;
  } catch {
    return null;
  }
}

/** The segment's lines, refused whole when one is not an event of this very stream. */
function linesOf(plain: Uint8Array, manifest: Manifest): string[] {
  const lines = new TextDecoder().decode(plain).split("\n").filter(Boolean);
  const foreign = lines.some((line) => {
    const event = eventOf(line);

    return event?.member !== manifest.member || event?.stream !== manifest.stream;
  });
  if (foreign) throw new Error("a segment holds events written as someone else");

  return lines;
}

/** The lines whose events the stream file lacks, so a sync killed after appending can rerun. */
function notYetHeld(ctx: TeamContext, manifest: Manifest, lines: string[]): string[] {
  const file = streamFile(ctx.home, ctx.log.team, manifest.member, manifest.stream);
  const held = new Set(readLines(file).map((line) => eventOf(line)?.id));

  return lines.filter((line) => !held.has(eventOf(line)?.id));
}

type Taken = { gap: string } | { rejected: string } | { lines: number };

async function takeSegment(
  ctx: TeamContext,
  manifest: Manifest,
  ref: SegmentRef
): Promise<Taken> {
  const name = segmentName(manifest.member, manifest.stream, ref.seq);
  const blob = await ctx.store.get(name);
  if (!blob) return { gap: name };

  if (sha384Hex(blob) !== ref.hash)
    return { rejected: `${name}: does not match its manifest` };

  const epoch = ctx.log.state.epochs.find((e) => e.eid === ref.eid);
  if (!epoch) return { rejected: `${name}: names a team key the log does not` };

  const place = segmentPlace(ctx.log.team, manifest.member, manifest.stream, ref);
  const lines = linesOf(
    await open(await segmentKey(ctx, epoch, place), blob, place),
    manifest
  );
  const fresh = notYetHeld(ctx, manifest, lines);
  appendLines(
    streamFile(ctx.home, ctx.log.team, manifest.member, manifest.stream),
    fresh
  );
  keepSealed(ctx.home, ctx.log.team, name, blob);

  return { lines: fresh.length };
}

const safely = (work: Promise<Taken>, key: string): Promise<Taken> =>
  work.catch((err: Error) => ({ rejected: `${key}: ${err.message}` }));

/** Takes in a stream's new segments in order, stopping at the first one missing or refused. */
async function takeStream(
  ctx: TeamContext,
  state: StreamsState,
  r: Received,
  result: StreamsResult
) {
  const key = `${r.manifest.member}/${r.manifest.stream}`;
  const applied = state.applied[key] ?? { seq: 0, counter: 0 };
  const pending = r.manifest.segments
    .filter((s) => s.seq > applied.seq)
    .sort((a, b) => a.seq - b.seq);

  for (const ref of pending) {
    const taken =
      ref.seq === applied.seq + 1
        ? await safely(takeSegment(ctx, r.manifest, ref), key)
        : { gap: `${key}: segment ${applied.seq + 1}` };
    if (!("lines" in taken)) {
      if ("gap" in taken) result.gaps.push(taken.gap);
      else result.rejected.push(taken.rejected);
      break;
    }

    result.pulled += taken.lines;
    applied.seq = ref.seq;
  }

  state.applied[key] = { seq: applied.seq, counter: r.manifest.counter };
  keepSealed(ctx.home, ctx.log.team, r.name, r.bytes);
}

async function pull(ctx: TeamContext, state: StreamsState, result: StreamsResult) {
  const received = await fetchManifests(ctx, streamId(ctx.home, ctx.log.team), result);
  const verdicts = signatureChecks(ctx, received);

  for (const [i, r] of received.entries()) {
    const seen = state.applied[`${r.manifest.member}/${r.manifest.stream}`]?.counter ?? 0;
    const why = refusal(ctx, r, verdicts[i], seen);
    if (why) result.rejected.push(`${r.name}: ${why}`);
    else await takeStream(ctx, state, r, result);
  }
}

/** One team sync: upload this machine's new lines, then take in every other writer's. */
export async function syncStreams(ctx: TeamContext): Promise<StreamsResult> {
  const state = readStreamsState(ctx.home, ctx.log.team);
  const result: StreamsResult = { pushed: 0, pulled: 0, rejected: [], gaps: [] };
  result.pushed = await publish(ctx, state, result);
  saveStreamsState(ctx.home, ctx.log.team, state);
  await pull(ctx, state, result);
  saveStreamsState(ctx.home, ctx.log.team, state);

  return result;
}
