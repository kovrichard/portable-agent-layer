/** "#126" for a PR URL or bare number; any other ref as it is. */
export function prNumber(ref: string): string {
  const digits = /(\d+)$/.exec(ref)?.[1];

  return digits ? `#${digits}` : ref;
}
