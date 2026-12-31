/**
 * Runs the advisor eval on the frozen test set and scores it against PASS_BAR.md.
 *   bun eval/advisor/run.ts advise [n]   advice for up to n points, one at a time
 *   bun eval/advisor/run.ts judge        grade every advice not yet graded
 *   bun eval/advisor/run.ts report       the metrics, and 10 gradings to check by hand
 * Advice is asked through advisorRequest(), never advise(), so no advisor_call
 * event lands in bronze for a replayed session.
 */

import { existsSync } from "node:fs";
import { appendFile } from "node:fs/promises";
import { resolve } from "node:path";
import { advisorRequest } from "../../src/advisor/advise";
import type { FittedHistory } from "../../src/advisor/history";
import { paths } from "../../src/core/paths";
import { inference } from "../../src/inference/inference";
import { type Grades, judgeRequest } from "./grading";
import type { Labels } from "./labels";

const REVIEW_COUNT = 10;
const JUDGE_CONCURRENCY = 4;

const setDir = () => resolve(paths.adaptation(), "test-sets", "advisor");
const file = (name: string) => resolve(setDir(), name);

type Point = Labels & { sessionId: string; callId: string; history: FittedHistory };

interface Advice {
  callId: string;
  advice: string;
  error: string | null;
  ms: number;
  costUsd: number | null;
  model?: string;
}

type Graded = Grades & { callId: string; costUsd: number | null };

async function readJsonl<T>(name: string): Promise<T[]> {
  if (!existsSync(file(name))) return [];
  const text = (await Bun.file(file(name)).text()).trim();

  return text ? text.split("\n").map((line) => JSON.parse(line) as T) : [];
}

const append = (name: string, record: unknown) =>
  appendFile(file(name), `${JSON.stringify(record)}\n`);

async function adviseOne(point: Point): Promise<Advice> {
  const started = performance.now();
  const result = await inference({
    ...advisorRequest(point.history, point.sessionId),
    caller: "advisor-eval",
  });
  const advice = result.success ? (result.output?.trim() ?? "") : "";

  return {
    callId: point.callId,
    advice,
    error: advice ? null : (result.error ?? "no reply"),
    ms: Math.round(performance.now() - started),
    costUsd: result.usage?.costUsd ?? null,
    model: result.model,
  };
}

async function adviseAll(limit: number): Promise<void> {
  const done = new Set((await readJsonl<Advice>("advice.jsonl")).map((a) => a.callId));
  const next = (await readJsonl<Point>("test-set.jsonl"))
    .filter((p) => !done.has(p.callId))
    .slice(0, limit);

  for (const point of next) {
    const advice = await adviseOne(point);
    await append("advice.jsonl", advice);
    console.log(
      `${point.callId} ${point.phase} ${(advice.ms / 1000).toFixed(0)}s ${advice.costUsd ?? "?"} USD ${advice.error ?? ""}`
    );
  }
}

async function gradeOne(point: Point, advice: Advice): Promise<Graded | null> {
  const result = await inference(judgeRequest(point.history, point, advice.advice));
  if (!result.success || !result.output) {
    console.error(`${point.callId}: ${result.error ?? "no reply"}`);
    return null;
  }

  return {
    callId: point.callId,
    ...(JSON.parse(result.output) as Grades),
    costUsd: result.usage?.costUsd ?? null,
  };
}

async function judgeAll(): Promise<void> {
  const points = new Map(
    (await readJsonl<Point>("test-set.jsonl")).map((p) => [p.callId, p])
  );
  const graded = new Set((await readJsonl<Graded>("grades.jsonl")).map((g) => g.callId));
  const pending = (await readJsonl<Advice>("advice.jsonl")).filter(
    (a) => a.advice && !graded.has(a.callId) && points.has(a.callId)
  );

  for (let i = 0; i < pending.length; i += JUDGE_CONCURRENCY) {
    const batch = pending.slice(i, i + JUDGE_CONCURRENCY);
    const grades = await Promise.all(
      batch.map((a) => gradeOne(points.get(a.callId) as Point, a))
    );
    for (const grade of grades.filter((g) => g !== null))
      await append("grades.jsonl", grade);
  }
}

const share = (hits: number, of: number) =>
  `${hits}/${of} (${of ? Math.round((100 * hits) / of) : 0}%)`;

function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);

  return sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] ?? 0;
}

function metricLines(points: Point[], advice: Advice[], grades: Map<string, Graded>) {
  const graded = points.filter((p) => grades.has(p.callId));
  const gradeOf = (p: Point) => grades.get(p.callId) as Graded;
  const withProblem = graded.filter((p) => p.laterProblem);
  const withAdvice = graded.filter((p) => p.restatedAdvice);
  const answered = advice.filter((a) => a.advice);
  const costs = answered.flatMap((a) => (a.costUsd === null ? [] : [a.costUsd]));

  return [
    `catch rate   ${share(withProblem.filter((p) => gradeOf(p).catches).length, withProblem.length)}   bar ≥50%, kill <30%`,
    `agreement    ${share(withAdvice.filter((p) => gradeOf(p).agrees).length, withAdvice.length)}   bar ≥60%`,
    `harm         ${graded.filter((p) => gradeOf(p).harmful).length} of ${graded.length}   bar ≤1, kill ≥3`,
    `specificity  ${share(graded.filter((p) => gradeOf(p).specific).length, graded.length)}   bar ≥80%`,
    `failures     ${advice.length - answered.length} of ${advice.length}   bar ≤1`,
    `latency p90  ${(
      quantile(
        answered.map((a) => a.ms),
        0.9
      ) / 1000
    ).toFixed(0)} s   bar ≤90 s`,
    `cost median  ${quantile(costs, 0.5).toFixed(2)} USD   bar ≤1.50, kill >3`,
  ];
}

function byPhase(points: Point[], grades: Map<string, Graded>): string[] {
  return ["start", "stuck", "done"].map((phase) => {
    const own = points.filter(
      (p) => p.phase === phase && p.laterProblem && grades.has(p.callId)
    );
    const caught = own.filter((p) => grades.get(p.callId)?.catches).length;

    return `  ${phase.padEnd(6)} catch ${share(caught, own.length)}`;
  });
}

function reviewEntry(point: Point, advice: Advice, grade: Graded): string {
  return [
    `## ${point.callId} (${point.phase}, session ${point.sessionId.slice(0, 8)})`,
    `**Later problem:** ${point.laterProblem ?? "none"}`,
    `**Original advice's main point:** ${point.restatedAdvice ?? "none"}`,
    `**PAL advice:**\n\n${advice.advice}`,
    `**Judge:** catches ${grade.catches}: ${grade.catchWhy}\nagrees ${grade.agrees}: ${grade.agreeWhy}\nharmful ${grade.harmful}: ${grade.harmWhy}\nspecific ${grade.specific}: ${grade.specificWhy}`,
    "**Your verdict (agree / disagree, which field):**",
  ].join("\n\n");
}

async function report(): Promise<void> {
  const points = await readJsonl<Point>("test-set.jsonl");
  const advice = await readJsonl<Advice>("advice.jsonl");
  const grades = new Map(
    (await readJsonl<Graded>("grades.jsonl")).map((g) => [g.callId, g])
  );
  console.log(metricLines(points, advice, grades).join("\n"));
  console.log(byPhase(points, grades).join("\n"));

  const adviceOf = new Map(advice.map((a) => [a.callId, a]));
  const sample = points
    .filter((p) => grades.has(p.callId))
    .sort((a, b) => a.callId.localeCompare(b.callId))
    .filter((_, i, all) => i % Math.max(1, Math.floor(all.length / REVIEW_COUNT)) === 0)
    .slice(0, REVIEW_COUNT);
  const review = sample.map((p) =>
    reviewEntry(p, adviceOf.get(p.callId) as Advice, grades.get(p.callId) as Graded)
  );
  await Bun.write(
    file("review.md"),
    `# Gradings to check\n\n${review.join("\n\n---\n\n")}\n`
  );
  console.log(`\n${sample.length} gradings to check: ${file("review.md")}`);
}

const [stage, arg] = process.argv.slice(2);
if (stage === "advise") await adviseAll(Number(arg ?? Number.POSITIVE_INFINITY));
else if (stage === "judge") await judgeAll();
else if (stage === "report") await report();
else console.error("stages: advise [n] | judge | report");
