import type { MethodMeta, SolveResponse } from "../types/api";
import { mainAnswer } from "./answer";
import { plainText } from "./format";
import { givenItems } from "./problem";
import { splitWorking } from "./workingLines";

/** The solved problem as plain text, for pasting into notes. */
export function solutionText(
  meta: MethodMeta,
  inputs: Record<string, unknown>,
  response: SolveResponse,
): string {
  const answer = mainAnswer(response, inputs);
  const given = givenItems(meta, inputs).map(({ label, value }) => `  ${label} = ${value}`);
  const steps = response.steps.flatMap((step, index) => [
    `${index + 1}. ${step.title}`,
    ...splitWorking(step.latex).map((line) => `   ${line}`),
    ...(step.note ? [`   ${step.note}`] : []),
  ]);
  return [
    meta.name,
    "Given",
    ...given,
    ...(answer ? [`Answer: ${answer.text}`] : []),
    ...response.warnings.map(plainText),
    "Working",
    ...steps,
  ].join("\n");
}
