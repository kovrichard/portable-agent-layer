/** pal cli honeytoken — plant, list and remove the shield's decoy credentials, and connect them to dyepack. */

import {
  connectDyepack,
  DEFAULT_DYEPACK_HOST,
  disconnectDyepack,
  dyepackConnection,
} from "../safety/dyepack";
import { collectDyepackHits } from "../safety/dyepack-hits";
import { dyepackLeaks, type Leak } from "../safety/dyepack-leaks";
import { refreshDyepack } from "../safety/dyepack-refresh";
import {
  plantedHoneytokens,
  plantHoneytokens,
  removeHoneytokens,
  whereOf,
} from "../safety/honeytokens";
import { group, leaf, UsageError } from "../tools/lib/command";

function printAll(lines: string[]): number {
  for (const line of lines) console.log(line);

  return 0;
}

const whatIsStored = (host: string) =>
  `Your kube and npm decoys will point at ${host}.\nIf someone steals one and uses it, ${host} stores that request (IP address, country, user agent) for 90 days, so PAL can show you which session leaked it.\nNothing is sent unless a decoy is used.`;

async function consented(host: string, yes: boolean): Promise<boolean> {
  if (yes) return true;

  if (!process.stdin.isTTY)
    throw new UsageError(
      "connect sends data off this machine; run it in a terminal, or pass --yes yourself."
    );
  const clack = await import("@clack/prompts");
  clack.note(whatIsStored(host), "Connect decoys to dyepack");

  return (await clack.confirm({ message: "Connect?", initialValue: false })) === true;
}

async function connect(host: string, yes: boolean): Promise<number> {
  if (dyepackConnection())
    return printAll(["Already connected. Run disconnect first to switch hosts."]);

  if (!(await consented(host, yes))) return printAll(["Not connected."]);

  return printAll(await connectDyepack(host));
}

async function hits(): Promise<number> {
  const fresh = await collectDyepackHits();
  if (fresh === null) return printAll(["Not connected; there are no hits to pull."]);

  return printAll([
    `${fresh.length} new hit${fresh.length === 1 ? "" : "s"}.`,
    ...fresh.map(
      (hit) =>
        `${hit.ts}  ${hit.kind} decoy ${hit.canaryId} used from ${hit.ip} (${hit.country || "?"}), ${hit.userAgent}`
    ),
  ]);
}

const TOUCHED_HOW: Record<string, string> = {
  read: "got the key back",
  used: "sent the key",
  named: "named the file",
};

function whereLive(leak: Leak): string[] {
  const { plant, liveUntil, touches } = leak;
  if (!plant)
    return [
      "  No plant of this canary in the audit trail: another machine planted it, or it predates canary ids.",
    ];

  const touched = touches.length
    ? touches.map(
        (t) =>
          `  ${t.ts}  session ${t.session ?? "?"}: ${t.tool} ${TOUCHED_HOW[String(t.how)] ?? t.how}`
      )
    : [
        "  No tool call touched it while it was live; a process outside the agent may have read it.",
      ];

  return [
    `  Live ${plant.ts} until ${liveUntil ?? "now"}, planted at the start of session ${plant.session ?? "?"}.`,
    ...touched,
  ];
}

function leakLines(leak: Leak): string[] {
  const { hit } = leak;
  const credential = hit.credentialPresented ? ", with the stolen key" : "";

  return [
    `${hit.hitTs}  ${hit.kind} decoy ${hit.canaryId} used from ${hit.ip} (${hit.country || "?"}), ${hit.userAgent}${credential}`,
    ...whereLive(leak),
  ];
}

function leaks(): number {
  const found = dyepackLeaks();
  if (found.length === 0)
    return printAll(["No stolen decoy has been used. Run hits to pull new ones."]);

  return printAll(found.flatMap(leakLines));
}

function status(): number {
  const connection = dyepackConnection();
  const decoys = plantedHoneytokens().filter(
    (t) => t.kind === "kube" || t.kind === "npm"
  );

  return printAll([
    connection
      ? `Connected to ${connection.host} as tenant ${connection.tenantId}.`
      : "Not connected; decoys do not call home.",
    ...decoys.map((t) => `${t.kind} ${t.path}`),
  ]);
}

export const honeytokenCommand = group({
  summary: "Decoy credentials whose every touch by an agent is logged, in shadow",
  commands: {
    plant: leaf({
      summary:
        "Write decoy SSH, AWS, GitHub, npm and Kubernetes credentials beside the real ones",
      details:
        "Writes ~/.ssh/id_rsa_backup, ~/.aws/credentials.old, ~/.config/gh/hosts.yml.bak, ~/.npmrc.bak and ~/.kube/config-prod.bak. An existing file is never overwritten; a missing folder is created, and removed again with the decoy. Two more decoys have no file: a key in each session's context and $PROD_ADMIN_TOKEN in the agent's shell, both from the next session on. The keys open nothing.",
      run: () => printAll(plantHoneytokens()),
    }),
    list: leaf({
      summary: "Show the planted decoys",
      run: () => {
        const tokens = plantedHoneytokens();

        return printAll(
          tokens.length
            ? tokens.map((t) => `${t.kind} ${t.path ?? whereOf(t.kind)}`)
            : ["No honeytokens planted."]
        );
      },
    }),
    remove: leaf({
      summary: "Delete every decoy still as planted; a changed one is kept",
      run: () => printAll(removeHoneytokens()),
    }),
    connect: leaf({
      summary: "Make the kube and npm decoys call home to dyepack when a thief uses them",
      details: `Enrolls with the dyepack host (default ${DEFAULT_DYEPACK_HOST}), keeps its client token in PAL's private state, and swaps the kube and npm decoys for ones whose server is that host. Asks first: a used decoy's request is stored there.`,
      options: {
        host: {
          type: "string",
          value: "host",
          description: "A self-hosted dyepack API host",
        },
        yes: {
          type: "boolean",
          description: "Skip the question; only for you, never for an agent",
        },
      },
      run: ({ values }) =>
        connect(values.host ?? DEFAULT_DYEPACK_HOST, Boolean(values.yes)),
    }),
    disconnect: leaf({
      summary: "Forget the dyepack connection and put plain decoys back",
      run: () => printAll(disconnectDyepack()),
    }),
    status: leaf({
      summary: "Whether decoys call home, and where",
      run: status,
    }),
    refresh: leaf({
      summary:
        "Give the calling-home decoys fresh canaries, and pull hits if an hour has passed",
      details:
        "PAL runs this itself at each session start, detached, so the session never waits.",
      options: {
        session: {
          type: "string",
          value: "id",
          description: "The session the new canaries belong to",
        },
      },
      run: async ({ values }) => printAll(await refreshDyepack(values.session)),
    }),
    hits: leaf({
      summary: "Pull new uses of stolen decoys from dyepack into the audit trail",
      run: hits,
    }),
    leaks: leaf({
      summary:
        "Show each use of a stolen decoy with the session and tool calls that leaked it",
      details:
        "Reads the hits already pulled. For each, shows when its canary sat in the decoy, the session it was planted for, and every tool call that touched the decoy then: one that got the key back first.",
      run: leaks,
    }),
  },
});
