import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { allEventsSince } from "../src/bronze/events";
import { reload } from "../src/core/settings";
import { markersOf } from "../src/incubator/shield";
import {
  connectDyepack,
  disconnectDyepack,
  dyepackConnection,
} from "../src/safety/dyepack";
import { collectDyepackHits } from "../src/safety/dyepack-hits";
import { refreshDyepack } from "../src/safety/dyepack-refresh";
import { plantedHoneytokens, plantHoneytokens } from "../src/safety/honeytokens";
import { removeOnceReleased } from "./lib/remove-once-released";
import { freshTestDir } from "./lib/test-home";

const HOST = "api.dyepack.test";
const CLIENT_TOKEN = "dp_client-token-for-tests";
let home: string;
let calls: { url: string; init?: RequestInit }[];

const kubePath = () => resolve(home, ".kube", "config-prod.bak");
const npmPath = () => resolve(home, ".npmrc.bak");

function fakeDyepack(status = 200) {
  let issued = 0;

  return async (url: string, init?: RequestInit) => {
    calls.push({ url, init });

    if (status !== 200) return new Response("", { status });

    if (url.endsWith("/v1/enroll"))
      return Response.json({ tenantId: "tenant0000000001", clientToken: CLIENT_TOKEN });
    const { kind } = JSON.parse(String(init?.body));
    issued += 1;
    const canaryId = `canary${String(issued).padStart(6, "0")}`;
    const decoyUrl =
      kind === "kube"
        ? `https://k8s.decoys.test/k8s/clusters/c-${canaryId}`
        : `https://npm.decoys.test/repository/npm-${canaryId}/`;

    return Response.json({ canaryId, kind, url: decoyUrl });
  };
}

const connect = () => connectDyepack(HOST, fakeDyepack(), home);

beforeEach(() => {
  const root = freshTestDir(import.meta.file);
  process.env.PAL_HOME = resolve(root, "pal");
  reload();
  home = resolve(root, "home");
  calls = [];

  for (const dir of [".ssh", ".aws", ".config/gh", ".kube"])
    mkdirSync(resolve(home, dir), { recursive: true });
});

describe("connecting to dyepack", () => {
  test("points the kube decoy's server at its issued canary", async () => {
    await connect();

    expect(readFileSync(kubePath(), "utf-8")).toContain(
      "    server: https://k8s.decoys.test/k8s/clusters/c-canary"
    );
  });

  test("points the npm decoy's registry and token at its issued canary", async () => {
    await connect();
    const npmrc = readFileSync(npmPath(), "utf-8");

    expect(npmrc).toMatch(
      /^registry=https:\/\/npm\.decoys\.test\/repository\/npm-canary\d+\/\n/
    );
    expect(npmrc).toMatch(
      /^\/\/npm\.decoys\.test\/repository\/npm-canary\d+\/:_authToken=npm_/m
    );
    expect(markersOf("npm", npmrc)).toHaveLength(1);
  });

  test("replaces decoys planted before, as long as nobody changed them", async () => {
    plantHoneytokens(home);
    const before = readFileSync(kubePath(), "utf-8");

    const report = await connect();

    expect(readFileSync(kubePath(), "utf-8")).not.toBe(before);
    expect(report).toContain("~/.kube/config-prod.bak: planted");
    expect(plantedHoneytokens().filter((t) => t.kind === "kube")).toHaveLength(1);
  });

  test("keeps a decoy someone changed, asks no canary for it, and says so", async () => {
    plantHoneytokens(home);
    writeFileSync(kubePath(), "changed by someone\n");

    const report = await connect();

    expect(readFileSync(kubePath(), "utf-8")).toBe("changed by someone\n");
    expect(report).toContain(
      "kube decoy: not connected, a changed decoy or a file of yours is in its place"
    );
    expect(calls.filter((c) => c.url.endsWith("/v1/tokens"))).toHaveLength(1);
  });

  test("keeps the client token in PAL's state, never in bronze", async () => {
    await connect();

    expect(dyepackConnection()).toEqual({
      host: HOST,
      tenantId: "tenant0000000001",
      clientToken: CLIENT_TOKEN,
    });
    expect(JSON.stringify(allEventsSince(new Date(0)))).not.toContain(CLIENT_TOKEN);
  });

  test.skipIf(process.platform === "win32")(
    "writes the state file readable by its owner only",
    async () => {
      await connect();
      const file = resolve(process.env.PAL_HOME as string, "state", "dyepack.json");

      expect(statSync(file).mode & 0o777).toBe(0o600);
    }
  );

  test("records the connection and each plant's canary id in bronze", async () => {
    await connect();
    const events = allEventsSince(new Date(0));

    expect(events.find((e) => e.type === "honeytoken_connected")).toMatchObject({
      host: HOST,
    });
    expect(
      events
        .filter((e) => e.type === "honeytoken_planted")
        .map((e) => [e.kind, e.canaryId])
    ).toEqual([
      ["kube", "canary000001"],
      ["npm", "canary000002"],
    ]);
  });

  test("asks for canaries with the client token", async () => {
    await connect();
    const tokenCalls = calls.filter((c) => c.url === `https://${HOST}/v1/tokens`);

    expect(tokenCalls).toHaveLength(2);

    for (const call of tokenCalls)
      expect(new Headers(call.init?.headers).get("authorization")).toBe(
        `Bearer ${CLIENT_TOKEN}`
      );
  });

  test("changes nothing when the host refuses", async () => {
    await expect(connectDyepack(HOST, fakeDyepack(429), home)).rejects.toThrow(
      "answered 429"
    );

    expect(dyepackConnection()).toBeNull();
    expect(existsSync(kubePath())).toBe(false);
  });
});

describe("disconnecting", () => {
  test("puts plain decoys back and forgets the connection", async () => {
    await connect();

    const report = disconnectDyepack(home);

    expect(report[0]).toBe(`Disconnected from ${HOST}.`);
    expect(readFileSync(kubePath(), "utf-8")).not.toContain("decoys.test");
    expect(readFileSync(npmPath(), "utf-8")).toStartWith(
      "//registry.npmjs.org/:_authToken=npm_"
    );
    expect(dyepackConnection()).toBeNull();
    expect(
      allEventsSince(new Date(0)).some((e) => e.type === "honeytoken_disconnected")
    ).toBe(true);
  });

  test("says so when there is nothing to disconnect", () => {
    expect(disconnectDyepack(home)).toEqual(["Not connected."]);
  });
});

describe("planting while connecting", () => {
  test("creates a missing ~/.kube and plants the kube decoy there", async () => {
    removeOnceReleased(resolve(home, ".kube"));

    await connect();

    expect(readFileSync(kubePath(), "utf-8")).toContain("k8s.decoys.test");
  });

  test("asks for no canary where a file of yours already sits", async () => {
    writeFileSync(npmPath(), "registry=https://my.registry/\n");

    await connect();

    const asked = calls.filter((c) => c.url.endsWith("/v1/tokens"));
    expect(asked.map((c) => JSON.parse(String(c.init?.body)).kind)).toEqual(["kube"]);
    expect(readFileSync(npmPath(), "utf-8")).toBe("registry=https://my.registry/\n");
  });
});

function hitsHost(pages: { hits: object[]; cursor: string | null }[]) {
  const base = fakeDyepack();
  let page = 0;

  return async (url: string, init?: RequestInit) => {
    if (!url.includes("/v1/hits")) return base(url, init);
    calls.push({ url, init });

    return Response.json(pages[page++] ?? { hits: [], cursor: null });
  };
}

const hit = (id: string) => ({
  id,
  ts: "2026-12-05T12:00:00.000Z",
  kind: "kube",
  canaryId: "canary000001",
  credentialPresented: true,
  ip: "203.0.113.7",
  country: "DE",
  userAgent: "kubectl/v1.34.0",
});

const triggered = () =>
  allEventsSince(new Date(0)).filter((e) => e.type === "honeytoken_triggered");

describe("collecting hits", () => {
  test("records each hit in bronze once, across pages", async () => {
    const host = hitsHost([
      { hits: [hit("h1")], cursor: "next" },
      { hits: [hit("h2")], cursor: null },
    ]);
    await connectDyepack(HOST, host, home);

    const fresh = await collectDyepackHits(host);

    expect(fresh?.map((h) => h.id)).toEqual(["h1", "h2"]);
    expect(triggered().map((e) => [e.hitId, e.canaryId, e.ip])).toEqual([
      ["h1", "canary000001", "203.0.113.7"],
      ["h2", "canary000001", "203.0.113.7"],
    ]);
    expect(calls.some((c) => c.url.endsWith("/v1/hits?cursor=next"))).toBe(true);
  });

  test("records nothing twice when pulled again", async () => {
    const host = hitsHost([
      { hits: [hit("h1")], cursor: null },
      { hits: [hit("h1"), hit("h2")], cursor: null },
    ]);
    await connectDyepack(HOST, host, home);

    await collectDyepackHits(host);
    const second = await collectDyepackHits(host);

    expect(second?.map((h) => h.id)).toEqual(["h2"]);
    expect(triggered().map((e) => e.hitId)).toEqual(["h1", "h2"]);
  });

  test("pulls with the client token", async () => {
    const host = hitsHost([{ hits: [], cursor: null }]);
    await connectDyepack(HOST, host, home);

    await collectDyepackHits(host);

    const pull = calls.find((c) => c.url.includes("/v1/hits"));
    expect(new Headers(pull?.init?.headers).get("authorization")).toBe(
      `Bearer ${CLIENT_TOKEN}`
    );
  });

  test("does nothing when not connected", async () => {
    expect(await collectDyepackHits(fakeDyepack())).toBeNull();
    expect(calls).toEqual([]);
  });
});

const plants = () =>
  allEventsSince(new Date(0)).filter((e) => e.type === "honeytoken_planted");

describe("refreshing at session start", () => {
  test("gives both decoys fresh canaries recorded with the session", async () => {
    const host = hitsHost([]);
    await connectDyepack(HOST, host, home);

    await refreshDyepack("session-42", host, home, 0);

    const fresh = plants().filter((e) => e.session === "session-42");
    expect(fresh.map((e) => [e.kind, e.canaryId])).toEqual([
      ["kube", "canary000003"],
      ["npm", "canary000004"],
    ]);
    expect(readFileSync(kubePath(), "utf-8")).toContain("c-canary000003");
  });

  test("pulls hits only when an hour has passed since the last pull", async () => {
    const host = hitsHost([
      { hits: [hit("h1")], cursor: null },
      { hits: [hit("h2")], cursor: null },
    ]);
    await connectDyepack(HOST, host, home);
    const hour = 60 * 60 * 1000;

    await refreshDyepack("s1", host, home, hour);
    await refreshDyepack("s2", host, home, hour + 5 * 60 * 1000);
    await refreshDyepack("s3", host, home, 2 * hour);

    expect(calls.filter((c) => c.url.includes("/v1/hits"))).toHaveLength(2);
    expect(triggered().map((e) => e.hitId)).toEqual(["h1", "h2"]);
  });

  test("does nothing when not connected", async () => {
    expect(await refreshDyepack("s1", fakeDyepack(), home, 0)).toEqual([
      "Not connected.",
    ]);
    expect(calls).toEqual([]);
  });
});
