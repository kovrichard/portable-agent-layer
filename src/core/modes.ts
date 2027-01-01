/** How much the agent does on its own, from least to most. Each level adds to the one before. */

export const MODES = ["reactive", "proactive", "delivering", "autonomous"] as const;

export type Mode = (typeof MODES)[number];

export const DEFAULT_MODE: Mode = "reactive";

export const isMode = (value: unknown): value is Mode =>
  MODES.some((mode) => mode === value);
