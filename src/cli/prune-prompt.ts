import { UsageError } from "../tools/lib/command";
import { askLine } from "./ask-line";

export function sizeLabel(bytes: number): string {
  return bytes >= 1024 ** 3
    ? `${(bytes / 1024 ** 3).toFixed(1)} GB`
    : `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

export function positiveInteger(text: string, flag: string): number {
  const value = Number(text);
  if (!Number.isInteger(value) || value < 1)
    throw new UsageError(`${flag} must be a whole number of at least 1`);

  return value;
}

/** A deletion cannot be undone, so the person at the terminal says yes to it. */
export async function confirmedDeletion(
  count: number,
  bytes: number,
  yes: boolean | undefined
): Promise<boolean> {
  if (yes) return true;
  const answer = await askLine(`Delete ${count} file(s), ${sizeLabel(bytes)}? (y/N) `);

  return /^y(es)?$/i.test(answer.trim());
}
