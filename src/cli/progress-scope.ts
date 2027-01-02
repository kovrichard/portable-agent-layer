import { scopeOf } from "../progress/progress-tree";

export const SCOPE = {
  type: "string",
  description: "Project or folder the work belongs to (default: the current one)",
} as const;

export function scopeFrom(values: { scope?: string }): string {
  return values.scope ?? scopeOf(process.cwd());
}
