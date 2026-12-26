import type { MethodMeta, SolveResponse } from "../types/api";
import { formatResultValue, plainText } from "./format";
import { givenItems, mainResult } from "./problem";
import { splitWorking } from "./workingLines";

/** The solved problem as plain text, for pasting into notes. */
export function solutionText(
  meta: MethodMeta,
  inputs: Record<string, unknown>,
  response: SolveResponse,
): string {
  const main = mainResult(response.result);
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
    ...(main ? [`Answer: ${main.key} = ${formatResultValue(main.value)}`] : []),
    ...response.warnings.map(plainText),
    "Working",
    ...steps,
  ].join("\n");
}
