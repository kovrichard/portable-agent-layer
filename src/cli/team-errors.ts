import { AccountError } from "../sync/account";
import { NeedsTerminalError } from "../sync/credential-setup";
import { S3StoreError } from "../sync/s3-store";
import { TeamKeyError } from "../team/epoch";
import { IamPolicyError } from "../team/iam-policy";
import { IdentityClashError } from "../team/identity";
import { LogError } from "../team/log";
import { LogRuleError } from "../team/log-rules";
import { MemberNameError } from "../team/member-names";
import { TeamError } from "../team/membership";
import { RetractError } from "../team/retract";
import { TeamPublishError } from "../team/team-bronze";
import { TeamSkillError } from "../team/team-skills";
import { UsageError } from "../tools/lib/command";

const USER_FACING = [
  AccountError,
  S3StoreError,
  NeedsTerminalError,
  IdentityClashError,
  TeamError,
  LogError,
  LogRuleError,
  TeamKeyError,
  TeamPublishError,
  TeamSkillError,
  IamPolicyError,
  RetractError,
  MemberNameError,
];

/** Team failures are the user's to act on, so they print as usage errors, not stack traces. */
export async function asUsage<T>(work: () => Promise<T> | T): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (USER_FACING.some((kind) => err instanceof kind))
      throw new UsageError((err as Error).message);
    throw err;
  }
}
