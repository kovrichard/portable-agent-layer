import { describe, expect, test } from "bun:test";
import { memberRecord } from "../src/team/log";
import {
  applyEntry,
  can,
  type EntryBody,
  genesisState,
  PERMISSIONS,
  type TeamState,
} from "../src/team/log-rules";
import { testIdentities } from "./lib/team";

const [owner, admin, writer, reader, stranger] = testIdentities(5);
const EID = "a".repeat(32);

function team(): TeamState {
  const state = genesisState({ kind: "genesis", name: "ac", owner: memberRecord(owner) });
  applyEntry(state, owner.member, {
    kind: "add",
    member: memberRecord(admin),
    role: "admin",
  });
  applyEntry(state, owner.member, {
    kind: "add",
    member: memberRecord(writer),
    role: "writer",
  });
  applyEntry(state, owner.member, {
    kind: "add",
    member: memberRecord(reader),
    role: "reader",
  });

  return state;
}

const refusal = (state: TeamState, author: string, body: EntryBody) => {
  try {
    applyEntry(state, author, body);
  } catch (err) {
    return (err as Error).message;
  }

  return "allowed";
};

describe("default roles", () => {
  test("give exactly their permissions", () => {
    const state = team();
    const held = (m: string) => PERMISSIONS.filter((p) => can(state, m, p));

    expect(held(owner.member)).toEqual([...PERMISSIONS]);
    expect(held(admin.member)).toEqual([
      "read",
      "write",
      "publish",
      "manage-members",
      "rotate",
      "redact",
    ]);
    expect(held(writer.member)).toEqual(["read", "write"]);
    expect(held(reader.member)).toEqual(["read"]);
    expect(held(stranger.member)).toEqual([]);
  });
});

describe("what each entry refuses", () => {
  test("membership changes", () => {
    const state = team();
    const add = (role: string) =>
      ({ kind: "add", member: memberRecord(stranger), role }) as const;

    expect(refusal(state, stranger.member, add("reader"))).toBe(
      `${stranger.member} is not a member`
    );
    expect(refusal(state, owner.member, add("boss"))).toBe("unknown role boss");
    expect(refusal(state, writer.member, add("reader"))).toBe(
      `${writer.member} may not manage members`
    );
    expect(refusal(state, admin.member, add("admin"))).toBe(
      "only an owner may give or take a privileged role"
    );
    expect(refusal(state, admin.member, add("owner"))).toBe(
      "only an owner may give or take a privileged role"
    );
    expect(
      refusal(state, owner.member, {
        kind: "add",
        member: memberRecord(reader),
        role: "reader",
      })
    ).toBe(`${reader.member} is already a member`);
    expect(
      refusal(state, owner.member, { kind: "role", member: reader.member, role: "boss" })
    ).toBe("unknown role boss");
    expect(
      refusal(state, admin.member, { kind: "role", member: owner.member, role: "writer" })
    ).toBe("only an owner may give or take a privileged role");
    expect(
      refusal(state, admin.member, { kind: "remove", member: stranger.member })
    ).toBe(`${stranger.member} is not a member`);
    expect(refusal(state, owner.member, { kind: "remove", member: owner.member })).toBe(
      "the team must keep at least one owner"
    );
    expect(
      refusal(state, owner.member, { kind: "role", member: owner.member, role: "admin" })
    ).toBe("the team must keep at least one owner");
    expect(
      refusal(state, admin.member, {
        kind: "role",
        member: reader.member,
        role: "writer",
      })
    ).toBe("allowed");
    expect(refusal(state, admin.member, { kind: "remove", member: owner.member })).toBe(
      "only an owner may give or take a privileged role"
    );
    expect(
      refusal(state, owner.member, { kind: "role", member: admin.member, role: "owner" })
    ).toBe("allowed");
    expect(refusal(state, admin.member, { kind: "remove", member: owner.member })).toBe(
      "allowed"
    );
  });

  test("roles and team keys", () => {
    const state = team();
    const define = (role: string, permissions: string[]) =>
      ({ kind: "define-role", role, permissions }) as EntryBody;
    const epoch = (eid: string) => ({ kind: "epoch", eid, commit: "c" }) as EntryBody;

    expect(refusal(state, admin.member, define("hr", ["read"]))).toBe(
      `${admin.member} may not define roles`
    );
    expect(refusal(state, owner.member, define("owner", ["read"]))).toBe(
      "the owner role cannot be redefined"
    );
    expect(refusal(state, owner.member, define("hr", ["read", "fly", "swim"]))).toBe(
      "unknown permission fly, swim"
    );
    expect(
      refusal(state, owner.member, define("hr", ["read", "manage-members", "read"]))
    ).toBe("allowed");
    expect(state.roles.get("hr")).toEqual(["read", "manage-members"]);
    expect(
      refusal(state, admin.member, {
        kind: "add",
        member: memberRecord(stranger),
        role: "hr",
      })
    ).toBe("only an owner may give or take a privileged role");

    expect(refusal(state, writer.member, epoch(EID))).toBe(
      `${writer.member} may not start a team key`
    );

    for (const bad of [`x${EID}`, `${EID}x`, "A".repeat(32), "a".repeat(31)])
      expect(refusal(state, admin.member, epoch(bad))).toBe(
        "a team key id must be 32 hex digits"
      );

    expect(refusal(state, admin.member, epoch(EID))).toBe("allowed");
    expect(refusal(state, owner.member, epoch(EID))).toBe(
      `team key ${EID} already exists`
    );
    expect(
      refusal(state, owner.member, {
        kind: "genesis",
        name: "x",
        owner: memberRecord(owner),
      })
    ).toBe("genesis can only be the first entry");
  });

  test("member records with keys of the wrong shape", () => {
    const state = team();
    const record = memberRecord(stranger);
    const signing = Buffer.from(record.signingPublicKey, "base64");
    const flipped = Buffer.from(signing);
    flipped[0] ^= 0xff;
    const add = (member: typeof record) =>
      refusal(state, owner.member, { kind: "add", member, role: "reader" });

    expect(
      add({ ...record, signingPublicKey: signing.subarray(1).toString("base64") })
    ).toMatch(/signing key is not \d+ bytes, version \d+$/);
    expect(add({ ...record, signingPublicKey: flipped.toString("base64") })).toMatch(
      /signing key is not \d+ bytes, version \d+$/
    );
    expect(add({ ...record, kemPublicKey: "AAAA" })).toMatch(
      /key exchange key is not \d+ bytes$/
    );
  });
});
