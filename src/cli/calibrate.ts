/**
 * pal cli calibrate — score a judgment against the labels the user gave on the
 * control room's Calibrate page.
 *
 * Subcommands:
 *   score <deck> [--split test|validation] [--low N] [--high N] [--json]
 */

import { DECKS, isDeck, type Split } from "../opinions/calibration";
import {
  type CalibrationScore,
  type Metrics,
  scoreDeck,
} from "../opinions/calibration-score";
import { group, leaf, runCommand, UsageError } from "../tools/lib/command";

const DEFAULT_LOW = 0.3;
const DEFAULT_HIGH = 0.8;

function threshold(name: string, value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1)
    throw new UsageError(`--${name} must be a number from 0 to 1`);

  return parsed;
}

function splitOption(value: string | undefined): Split {
  if (value === undefined || value === "validation") return "validation";

  if (value === "test") return "test";
  throw new UsageError("--split must be test or validation");
}

function metricsLine(name: string, m: Metrics | null): string {
  if (!m) return `${name.padEnd(9)} no Jev answers matched`;

  return `${name.padEnd(9)} precision ${m.precision}  recall ${m.recall}  F1 ${m.f1}`;
}

export function formatScore(score: CalibrationScore): string {
  const { low, high } = score.thresholds;
  const alone =
    score.jevAloneShare === null
      ? []
      : [
          `Jev decides alone on ${Math.round(score.jevAloneShare * 100)}% of weighted calls, wrong on ${score.jevAloneWrong}`,
        ];

  return [
    `${score.deck}, ${score.split} split: ${score.cases} labelled cases, ${score.corrections} corrections; cascade band ${low}–${high}`,
    metricsLine("pipeline", score.pipeline),
    metricsLine("jev@0.5", score.jev),
    metricsLine("cascade", score.cascade),
    ...alone,
  ].join("\n");
}

function cmdScore(
  deck: string | undefined,
  values: Record<string, string | boolean | undefined>
): number {
  if (!isDeck(deck)) throw new UsageError(`deck must be one of ${DECKS.join(", ")}`);
  const score = scoreDeck(deck, splitOption(values.split as string | undefined), {
    low: threshold("low", values.low as string | undefined, DEFAULT_LOW),
    high: threshold("high", values.high as string | undefined, DEFAULT_HIGH),
  });
  console.log(values.json === true ? JSON.stringify(score, null, 2) : formatScore(score));

  return 0;
}

export const calibrateCommand = group({
  summary: "Score judgments against the labels you gave on the Calibrate page",
  commands: {
    score: leaf({
      summary:
        "Compare the pipeline, Jev and the cascade with your labels; tune on validation, score test once",
      args: "<deck>",
      options: {
        split: { type: "string", description: "validation (default) or test" },
        low: {
          type: "string",
          description: "Jev decides 'not' below this (default 0.3)",
        },
        high: {
          type: "string",
          description: "Jev decides 'correction' at or above this (default 0.8)",
        },
        json: { type: "boolean", description: "Machine-readable output" },
      },
      run: ({ positionals, values }) => cmdScore(positionals[0], values),
    }),
  },
});

export function runCalibrate(args: string[]): Promise<number> {
  return runCommand(calibrateCommand, args, ["pal", "cli", "calibrate"]);
}
