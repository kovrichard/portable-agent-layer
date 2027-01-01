/**
 * Team streams in the team store. Each writer machine uploads its new lines as
 * one sealed segment, `seg/<member>/<stream>/<seq>`, under a key derived from
 * the current team key for that exact place, and lists every segment's hash in
 * a manifest it signs. Readers take in segments a current writer signed, and a
 * former writer's up to where the entry that took their write pinned them.
 */

import { existsSync, readFileSync } from "node:fs";
import { fetchAhead } from "../sync/ahead";
import type { BlobStore } from "../sync/blob-store";
import {
  currentEpoch,
  type EpochKeys,
  epochKey,
  keptEpochKeys,
  keyOutlivesReader,
} from "./epoch";
import type { Identity } from "./identity";
import { entryHash, statesOf, type TeamLog } from "./log";
import { can, type StreamPin } from "./log-rules";
import { sign, verifyAll } from "./pq";
import { deriveKey, open, seal, sha384Hex } from "./seal";
import {
  keepSealed,
  readStreamsState,
  type SegmentRef,
  type StreamsState,
  saveStreamsState,
  sealedCopy,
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

async function uploadSegment(
  ctx: TeamContext,
  stream: string,
  lines: string[],
  seq: number
) {
  const epoch = currentEpoch(ctx.log);
  const ref = { seq, eid: epoch.eid, hash: "" };
  const place = segmentPlace(ctx.log.team, ctx.me.member, stream, ref);
  const key = await epochKey(ctx.store, ctx.log, ctx.me, epoch, ctx.home);
  const blob = await seal(
    await deriveKey(key, ctx.log.team, place),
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

  for (const name of names.filter((n) => !MANIFEST_NAME.test(n)))
    result.rejected.push(`${name}: not a stream id`);

  await fetchAhead(
    names.filter((n) => MANIFEST_NAME.test(n)),
    (name) => ctx.store.get(name),
    async (name, fetching) => {
      const bytes = await fetching;
      const parsed = bytes ? parseManifest(name, bytes) : null;
      if (parsed) fetched.push(parsed);
      else if (bytes) result.rejected.push(`${name}: not a manifest`);
    }
  );

  return fetched;
}

/** Why a manifest is refused, or null when its signer signed exactly this. */
function refusal(ctx: TeamContext, r: Received, verified: boolean, seenCounter: number) {
  const { manifest } = r;
  if (
    manifest.team !== ctx.log.team ||
    r.name !== manifestName(manifest.member, manifest.stream)
  )
    return "names another place";

  if (!verified) return "bad signature";

  if (manifest.counter < seenCounter) return "rolled back";

  if (!manifest.segments.every((s) => Number.isInteger(s.seq) && s.seq >= 1))
    return "lists a segment number that is not one";

  if (manifest.head.n > ctx.log.head.n) return "ahead of the log this machine verified";

  return entryHash(ctx.log, manifest.head.n) === manifest.head.hash
    ? null
    : "signed on a fork of the log";
}

/** Each member who could write at some entry but cannot now, with the pins of the last entry that took it. */
function lostWriters(log: TeamLog): Map<string, Record<string, StreamPin>> {
  const states = statesOf(log);
  const pins = new Map<string, Record<string, StreamPin>>();

  for (const [i, after] of states.slice(1).entries()) {
    const body = log.entries[i + 1].body;
    const kept = "streams" in body ? body.streams : undefined;

    for (const m of states[i].members.keys())
      if (can(states[i], m, "write") && !can(after, m, "write"))
        pins.set(m, kept?.[m] ?? {});
  }

  for (const m of pins.keys()) if (can(log.state, m, "write")) pins.delete(m);

  return pins;
}

/** A lost writer's manifest cut to what the team held when write was taken, or why it cannot be. */
function asOfLoss(r: Received, pin: StreamPin | undefined): Received | string {
  if (!pin) return "not a writer";
  const segments = r.manifest.segments.filter((s) => s.seq <= pin.seq);
  if (refsHash(segments) !== pin.hash)
    return "differs from what the team held when its writer lost write";

  return { ...r, manifest: { ...r.manifest, segments } };
}

/** Every signing key a member ever had in the log, so a former writer's signature still checks. */
function signingKeys(log: TeamLog): Map<string, string> {
  const keys = new Map<string, string>();

  for (const { body } of log.entries) {
    if (body.kind === "genesis") keys.set(body.owner.member, body.owner.signingPublicKey);

    if (body.kind === "add") keys.set(body.member.member, body.member.signingPublicKey);
  }

  return keys;
}

/** One verdict per manifest; a signer the log never admitted has no key to check against. */
function signatureChecks(ctx: TeamContext, received: Received[]): boolean[] {
  const keys = signingKeys(ctx.log);
  const signer = (r: Received) => {
    const key = keys.get(r.manifest.member);

    return key === undefined ? undefined : { signingPublicKey: key };
  };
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
  ref: SegmentRef,
  blob: Bytes | null,
  keyOf: EpochKeys
): Promise<Taken> {
  const name = segmentName(manifest.member, manifest.stream, ref.seq);

  if (!blob) return { gap: name };

  if (sha384Hex(blob) !== ref.hash)
    return { rejected: `${name}: does not match its manifest` };

  const epoch = ctx.log.state.epochs.find((e) => e.eid === ref.eid);
  if (!epoch) return { rejected: `${name}: names a team key the log does not` };

  const place = segmentPlace(ctx.log.team, manifest.member, manifest.stream, ref);
  const lines = linesOf(
    await open(await deriveKey(await keyOf(epoch), ctx.log.team, place), blob, place),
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

const streamKey = ({ member, stream }: Manifest) => `${member}/${stream}`;

const appliedOf = (state: StreamsState, manifest: Manifest) =>
  state.applied[streamKey(manifest)] ?? { seq: 0, counter: 0 };

const pendingOf = (state: StreamsState, manifest: Manifest): SegmentRef[] =>
  manifest.segments
    .filter((s) => s.seq > appliedOf(state, manifest).seq)
    .sort((a, b) => a.seq - b.seq);

const fetchSegments = (ctx: TeamContext, state: StreamsState, m: Manifest) =>
  Promise.all(
    pendingOf(state, m).map((s) => ctx.store.get(segmentName(m.member, m.stream, s.seq)))
  );

/** Takes in a stream's new segments in order, stopping at the first one missing or refused. */
async function takeStream(
  ctx: TeamContext,
  state: StreamsState,
  r: Received,
  fetched: Promise<(Bytes | null)[]>,
  keyOf: EpochKeys,
  result: StreamsResult
) {
  const key = streamKey(r.manifest);
  const applied = { ...appliedOf(state, r.manifest) };
  const take = async (ref: SegmentRef, i: number) =>
    takeSegment(ctx, r.manifest, ref, (await fetched)[i], keyOf);

  for (const [i, ref] of pendingOf(state, r.manifest).entries()) {
    const taken =
      ref.seq === applied.seq + 1
        ? await safely(take(ref, i), key)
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
  const lost = lostWriters(ctx.log);
  const streams: Received[] = [];

  for (const [i, r] of received.entries()) {
    const seen = appliedOf(state, r.manifest).counter;
    const taken = admitted(ctx, r, verdicts[i], seen, lost);
    if ("refused" in taken) result.rejected.push(`${r.name}: ${taken.refused}`);
    else streams.push(taken);
  }

  const keyOf = keptEpochKeys((e) => epochKey(ctx.store, ctx.log, ctx.me, e, ctx.home));
  await fetchAhead(
    streams,
    (r) => fetchSegments(ctx, state, r.manifest),
    (r, fetched) => takeStream(ctx, state, r, fetched, keyOf, result)
  );
}

/** The manifest as this machine may take it in, or why it is refused. */
function admitted(
  ctx: TeamContext,
  r: Received,
  verified: boolean,
  seenCounter: number,
  lost: Map<string, Record<string, StreamPin>>
): Received | { refused: string } {
  const { member, stream } = r.manifest;
  const kept = can(ctx.log.state, member, "write")
    ? r
    : asOfLoss(r, lost.get(member)?.[stream]);
  if (typeof kept === "string") return { refused: kept };
  const why = refusal(ctx, kept, verified, seenCounter);

  return why ? { refused: why } : kept;
}

const refsHash = (segments: SegmentRef[]) =>
  sha384Hex(
    encoder.encode(segments.map((s) => `${s.seq}|${s.eid}|${s.hash}`).join("\n"))
  );

/** The segments of the manifest this machine last verified for a stream, or none. */
function verifiedSegments(home: string, team: string, member: string, stream: string) {
  const path = sealedCopy(home, team, manifestName(member, stream));
  if (!existsSync(path)) return [];

  return parseManifest(path, readFileSync(path))?.manifest.segments ?? [];
}

/** Where each of a member's streams stands on this machine, so an entry taking their write keeps exactly that. */
export function streamPins(home: string, team: string, member: string) {
  const { applied } = readStreamsState(home, team);
  const pins: Record<string, StreamPin> = {};

  for (const [key, { seq }] of Object.entries(applied)) {
    const [owner, stream] = key.split("/");
    if (owner !== member) continue;
    const held = verifiedSegments(home, team, member, stream).filter((s) => s.seq <= seq);
    pins[stream] = { seq, hash: refsHash(held) };
  }

  return pins;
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
