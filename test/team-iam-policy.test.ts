import { describe, expect, test } from "bun:test";
import {
  deleteCheck,
  IamPolicyError,
  iamPolicyLines,
  memberPolicy,
} from "../src/team/iam-policy";

const store = { kind: "s3" as const, bucket: "acme", prefix: "pal-team/t1/" };

describe("the member bucket policy", () => {
  test("allows list, read and write under the team prefix and denies delete there", () => {
    expect(memberPolicy(store)).toEqual({
      Version: "2012-10-17",
      Statement: [
        {
          Sid: "PalTeamList",
          Effect: "Allow",
          Action: ["s3:ListBucket"],
          Resource: "arn:aws:s3:::acme",
          Condition: { StringLike: { "s3:prefix": ["pal-team/t1/*"] } },
        },
        {
          Sid: "PalTeamReadWrite",
          Effect: "Allow",
          Action: ["s3:GetObject", "s3:PutObject"],
          Resource: "arn:aws:s3:::acme/pal-team/t1/*",
        },
        {
          Sid: "PalTeamNoDelete",
          Effect: "Deny",
          Action: ["s3:DeleteObject", "s3:DeleteObjectVersion"],
          Resource: "arn:aws:s3:::acme/pal-team/t1/*",
        },
      ],
    });
  });

  test("a store at the bucket root covers the whole bucket", () => {
    const root = memberPolicy({ ...store, prefix: "" }) as {
      Statement: { Resource: string }[];
    };

    expect(root.Statement.map((s) => s.Resource)).toEqual([
      "arn:aws:s3:::acme",
      "arn:aws:s3:::acme/*",
      "arn:aws:s3:::acme/*",
    ]);
  });

  test("the check deletes a key nobody wrote, with the store's profile and endpoint", () => {
    expect(deleteCheck(store)).toBe(
      "aws s3api delete-object --bucket acme --key pal-team/t1/pal-delete-check"
    );
    expect(
      deleteCheck({ ...store, profile: "work", endpoint: "https://minio:9000" })
    ).toBe(
      "aws s3api delete-object --bucket acme --key pal-team/t1/pal-delete-check --profile work --endpoint-url https://minio:9000"
    );
  });

  test("prints the policy and the check, with a note for a store outside AWS", () => {
    const lines = iamPolicyLines(store);

    expect(lines[0]).toBe("Attach to every member's credentials for this team:");
    expect(JSON.parse(lines[1])).toEqual(memberPolicy(store));
    expect(lines.at(-1)).toBe(`  ${deleteCheck(store)}`);
    expect(iamPolicyLines({ ...store, endpoint: "https://r2.example" })[0]).toContain(
      "Cloudflare R2 has no bucket policies"
    );
  });

  test("a folder store has no bucket policy", () => {
    expect(() => iamPolicyLines({ kind: "dir", path: "/tmp/team" })).toThrow(
      IamPolicyError
    );
  });
});
