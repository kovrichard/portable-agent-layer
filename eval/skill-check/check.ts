/**
 * Grades one output for promptfoo with the reader that ships.
 *   stdin: {"caseId": "F1", "output": "<model output>"}
 *   stdout: {"pass": boolean, "reason": string}
 */
import { CASES } from "./cases";
import { grade } from "./grading";

const { caseId, output } = JSON.parse(await Bun.stdin.text()) as {
  caseId: string;
  output: string;
};
const found = CASES.find((c) => c.id === caseId);
console.log(
  JSON.stringify(
    found ? grade(found, output) : { pass: false, reason: `no case ${caseId}` }
  )
);
