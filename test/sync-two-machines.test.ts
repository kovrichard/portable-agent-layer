import { beforeEach, describe, expect, test } from "bun:test";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { storeDir } from "../src/bronze/bronze";
import { appendEvent } from "../src/bronze/events";
import { appendImportLog } from "../src/bronze/import-log";
import { projectOpinions } from "../src/context/project-opinions";
import { writeContextDigests } from "../src/hooks/handlers/context-digests";
import { queueForReview, type ReviewItem } from "../src/knowledge/entity-extraction";
import { pendingReviews, rejectReview } from "../src/knowledge/entity-review";
import {
  addDraft,
  addOpinion,
  decideRule,
  readRules,
} from "../src/opinions/adaptation-rules";
import { appendTurn, readTurns } from "../src/opinions/adaptation-turns";
import { writeBinding } from "../src/progress/bindings";
import { renameProject } from "../src/progress/project-rename";
import { writeProject } from "../src/progress/projects";
import { appendProjectHistory } from "../src/progress/work-tracking";
import { ruleDraftEvents } from "../src/silver/rule-drafts";
import { directoryStore } from "../src/sync/blob-store";
import { randomKey } from "../src/sync/crypto";
import { syncOnce } from "../src/sync/sync";
import { fakeProject } from "./lib/projects-lib-fixture";
import { draftInput } from "./lib/rules";
import { freshTestDir } from "./lib/test-home";

type Machine = "A" | "B";

let dir: string;
let account: Uint8Array<ArrayBuffer>;
const homes: Record<Machine, string> = { A: "", B: "" };
const quarantined: string[] = [];

beforeEach(() => {
  dir = freshTestDir(import.meta.file);
  homes.A = resolve(dir, "a");
  homes.B = resolve(dir, "b");
  account = randomKey();
  quarantined.length = 0;
});

function on<T>(machine: Machine, work: () => T): T {
  process.env.PAL_HOME = homes[machine];

  return work();
}

async function sync(machine: Machine): Promise<void> {
  process.env.PAL_HOME = homes[machine];
  const result = await syncOnce({
    store: directoryStore(resolve(dir, "bucket")),
    account,
    home: homes[machine],
    machine: `m${machine}`,
  });
  quarantined.push(...result.quarantined.map((path) => `${machine}: ${path}`));
}

async function converge(): Promise<void> {
  await sync("A");
  await sync("B");
  await sync("A");
}

const reviewItem = (id: string): ReviewItem => ({
  ts: "2026-11-27T10:00:00.000Z",
  source: "test",
  id,
  reason: "unknown-existing",
  entity: {
    kind: "person",
    name: id,
    existing: "",
    aliases: [],
    role: "",
    organization: "",
    relation: "",
    fact: "",
  },
  candidates: [],
});

/** What an earlier PAL on either machine still writes. */
const candidatesFile = () => resolve(storeDir("rule-candidates"), "candidates.jsonl");

function useOnce(machine: Machine, n: number): void {
  const at = new Date(Date.UTC(2026, 10, 27, 10, n));
  appendTurn(
    {
      session: `${machine}${n}`,
      message: "no, the other one",
      replyEnd: "Renamed the key.",
      reaction: "corrected",
      issue: "wrong key",
    },
    at
  );
  appendFileSync(candidatesFile(), `${JSON.stringify({ id: `${machine}${n}` })}\n`);
  const draft = addDraft(draftInput({ when: `Draft ${machine}${n}` }));
  decideRule(draft.id, "denied");
  writeContextDigests();
  queueForReview([reviewItem(`${machine}${n}`)]);
  appendImportLog(homes[machine], {
    ts: at.toISOString(),
    archive: `${machine}${n}.zip`,
    mode: "merge",
    created: 0,
    merged: 0,
    identical: 0,
    conflicts: 0,
    skipped: 0,
    linesAdded: 0,
    quarantineDir: null,
  });
  appendProjectHistory(resolve(dir, "checkouts", "loose"), {
    date: "2026-11-27",
    title: `${machine}${n}`,
    summary: "s",
    insights: "i",
  });
}

function bindLooseProject(): void {
  const record = resolve(storeDir("project-history"), "loose");
  mkdirSync(record, { recursive: true });
  writeFileSync(
    resolve(record, "ISA.md"),
    '---\nname: "loose"\nstatus: "active"\ncreated: "2026-01-01"\n---\n\n## Goal\nShip.\n'
  );
  writeBinding("loose", resolve(dir, "checkouts", "loose"));
}

describe("two machines in normal use", () => {
  test("merge every store they both write without quarantining a file", async () => {
    on("A", () => useOnce("A", 1));
    await converge();

    for (let round = 2; round <= 3; round++) {
      on("A", () => useOnce("A", round));
      on("B", () => useOnce("B", round));
      on("B", () => rejectReview(`A${round - 1}`));

      if (round === 3) on("A", bindLooseProject);
      await converge();
    }

    expect(quarantined).toEqual([]);
  });

  test("end up reading the same rules, candidates, turns and review queue", async () => {
    for (let round = 1; round <= 2; round++) {
      on("A", () => useOnce("A", round));
      on("B", () => useOnce("B", round));
      await converge();
    }

    on("B", () => rejectReview("A1"));
    await converge();

    const view = () => ({
      rules: readRules()
        .map((r) => [r.id, r.status])
        .sort(),
      candidates: readFileSync(candidatesFile(), "utf-8").trim().split("\n").sort(),
      turns: readTurns(30, new Date("2026-11-28T00:00:00Z"))
        .map((t) => t.session)
        .sort(),
      pending: pendingReviews()
        .map((i) => i.id)
        .sort(),
    });
    const a = on("A", view);

    expect(on("B", view)).toEqual(a);
    expect(a.rules).toHaveLength(4);
    expect(a.candidates).toHaveLength(4);
    expect(a.pending).toEqual(["A2", "B1", "B2"]);
  });

  test("an answer given on one machine counts for the next draft on the other", async () => {
    const { id } = on("A", () => {
      const draft = addDraft(draftInput());
      appendEvent("rule_draft", { kind: draft.kind, outcome: "drafted", rule: draft.id });

      return draft;
    });
    await converge();
    on("B", () => decideRule(id, "denied"));
    await converge();

    expect(
      on("A", ruleDraftEvents).map((e) => [e.rule, e.outcome ?? e.decision])
    ).toEqual([
      [id, "drafted"],
      [id, "denied"],
    ]);
  });

  test("a project's opinion reaches the other machine's checkout, also after a rename there", async () => {
    const checkouts = { A: resolve(dir, "a-code"), B: resolve(dir, "b-code") };
    const heard = (machine: Machine) =>
      on(machine, () => projectOpinions(checkouts[machine]));
    on("A", () => {
      writeProject(fakeProject({ name: "shop", path: undefined, remote: "r" }));
      writeBinding("shop", checkouts.A);
      addOpinion({ when: "Naming", steering: "Snake case.", evidence: [] }, ["shop"]);
    });
    await converge();
    on("B", () => writeBinding("shop", checkouts.B));

    expect(on("B", readRules).map((r) => r.project)).toEqual(["shop"]);
    expect(heard("B")).toContain("- Naming: Snake case.");
    on("B", () => renameProject("shop", "store"));
    await sync("B");
    await sync("A");

    expect([heard("A"), heard("B")]).toEqual([
      expect.stringContaining("- Naming: Snake case."),
      expect.stringContaining("- Naming: Snake case."),
    ]);
  });
});
