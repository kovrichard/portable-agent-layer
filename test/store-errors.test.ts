import { expect, test } from "bun:test";
import { asUsage } from "../src/cli/team-errors";
import { AccountError } from "../src/sync/account";
import { explainedS3Error, S3StoreError } from "../src/sync/s3-store";
import { UsageError } from "../src/tools/lib/command";

test("a missing AWS key in team commands prints as a message, not a stack trace", async () => {
  const failing = asUsage(() => {
    throw new AccountError('the AWS profile "p" has no access key');
  });

  await expect(failing).rejects.toBeInstanceOf(UsageError);
});

test("a bucket in another region names the region PAL used and where to set it", () => {
  const err = explainedS3Error(
    Object.assign(new Error("must be addressed using the specified endpoint"), {
      code: "PermanentRedirect",
    }),
    "acme-bucket",
    "us-east-1"
  );

  expect(err).toBeInstanceOf(S3StoreError);
  expect(err.message).toMatch(/acme-bucket.*not in us-east-1[\s\S]*region = /);
});

test("any other S3 refusal keeps its code and message", () => {
  const err = explainedS3Error(
    Object.assign(new Error("Access Denied"), { code: "AccessDenied" }),
    "acme-bucket",
    "eu-central-1"
  );

  expect(err.message).toBe(
    'S3 refused bucket "acme-bucket": AccessDenied: Access Denied'
  );
});

test("S3 store errors print as messages in team commands", async () => {
  const failing = asUsage(() => {
    throw new S3StoreError("refused");
  });

  await expect(failing).rejects.toBeInstanceOf(UsageError);
});
