import { UsageError } from "../tools/lib/command";
import { askLine } from "./ask-line";

export function sizeLabel(bytes: number): string {
  return bytes >= 1024 ** 3
    ? `${(bytes / 1024 ** 3).toFixed(1)} GB`
    : `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

function integerFrom(text: string, flag: string, least: number): number {
  const value = Number(text);
  if (!text.trim() || !Number.isInteger(value) || value < least)
    throw new UsageError(`${flag} must be a whole number of at least ${least}`);

  return value;
}

export const positiveInteger = (text: string, flag: string) => integerFrom(text, flag, 1);
export const wholeNumber = (text: string, flag: string) => integerFrom(text, flag, 0);

/**
 * A deletion cannot be undone, so the person at a terminal says yes to it;
 * piped input is no answer.
 */
export async function confirmedDeletion(
  count: number,
  bytes: number,
  yes: boolean | undefined
): Promise<boolean> {
  if (yes) return true;

  if (!process.stdin.isTTY)
    throw new UsageError(
      "This deletes files for good; run it in a terminal, or pass --yes yourself."
    );
  const answer = await askLine(`Delete ${count} file(s), ${sizeLabel(bytes)}? (y/N) `);

  return /^y(es)?$/i.test(answer.trim());
}
