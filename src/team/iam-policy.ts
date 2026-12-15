/**
 * The bucket policy a team member's credentials need: read, list and write
 * under the team's prefix, and an explicit deny on deleting there, so no other
 * policy can grant it back. PAL never deletes from a team store, so a member
 * loses nothing; a rogue member or a leaked key can no longer wipe the log,
 * a stream or a team key. PAL prints it; the bucket admin applies it.
 */

import type { StoreConfig } from "../sync/account";

type S3Store = Extract<StoreConfig, { kind: "s3" }>;

export class IamPolicyError extends Error {}

const rootOf = (prefix: string) => (prefix ? `${prefix.replace(/\/+$/, "")}/` : "");

export function memberPolicy(store: S3Store): Record<string, unknown> {
  const objects = `arn:aws:s3:::${store.bucket}/${rootOf(store.prefix)}*`;

  return {
    Version: "2012-10-17",
    Statement: [
      {
        Sid: "PalTeamList",
        Effect: "Allow",
        Action: ["s3:ListBucket"],
        Resource: `arn:aws:s3:::${store.bucket}`,
        Condition: { StringLike: { "s3:prefix": [`${rootOf(store.prefix)}*`] } },
      },
      {
        Sid: "PalTeamReadWrite",
        Effect: "Allow",
        Action: ["s3:GetObject", "s3:PutObject"],
        Resource: objects,
      },
      {
        Sid: "PalTeamNoDelete",
        Effect: "Deny",
        Action: ["s3:DeleteObject", "s3:DeleteObjectVersion"],
        Resource: objects,
      },
    ],
  };
}

/** A delete of a key nobody wrote: allowed, it changes nothing; denied, it proves the policy holds. */
export function deleteCheck(store: S3Store): string {
  const profile = store.profile ? ` --profile ${store.profile}` : "";
  const endpoint = store.endpoint ? ` --endpoint-url ${store.endpoint}` : "";

  return `aws s3api delete-object --bucket ${store.bucket} --key ${rootOf(store.prefix)}pal-delete-check${profile}${endpoint}`;
}

export function iamPolicyLines(store: StoreConfig): string[] {
  if (store.kind !== "s3")
    throw new IamPolicyError(
      "This team's store is a folder; a bucket policy applies only to an S3 store"
    );

  const notAws = store.endpoint
    ? [
        `The store is at ${store.endpoint}: MinIO reads this policy as it is; Cloudflare R2 has no bucket policies, so give R2 tokens object read and write only.`,
        "",
      ]
    : [];

  return [
    ...notAws,
    "Attach to every member's credentials for this team:",
    JSON.stringify(memberPolicy(store), null, 2),
    "",
    "Check it with a member's credentials; AccessDenied means delete is refused:",
    `  ${deleteCheck(store)}`,
  ];
}
