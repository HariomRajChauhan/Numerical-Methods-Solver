import type { CSSProperties } from "react";

import type { SolveResponse, SolveStatus } from "../types/api";
import { formatResultValue, shortNumber } from "../utils/format";
import { mainResult } from "../utils/problem";
import { CopyButton } from "./CopyButton";
import { MathText } from "./MathText";
import { NumberText } from "./NumberText";
import { isTabular, ResultValue } from "./ResultValue";
import { Icon, type IconName } from "./ui/Icon";

interface ResultPanelProps {
  response: SolveResponse;
  /** The tolerance the student asked for, to judge the error against. */
  tolerance?: number;
  precision?: number;
}

const STATUS: Record<SolveStatus, { icon: IconName; tone: string; text: string }> = {
  converged: { icon: "check", tone: "text-success", text: "Converged" },
  max_iter: { icon: "alert", tone: "text-warning", text: "Stopped at the iteration limit" },
  diverged: { icon: "alert", tone: "text-warning", text: "Diverged" },
  failed: { icon: "alert", tone: "text-danger", text: "No solution" },
};

function humanize(key: string): string {
  // "f(root)" is a formula, not a sentence.
  if (key.includes("(")) return key;
  const label = key.replace(/_/g, " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** An interval such as [1.3247175, 1.3247185] needs enough decimals to tell its ends apart. */
function formatDistinct(value: unknown, precision: number): string {
  let text = formatResultValue(value, precision);
  if (!Array.isArray(value) || value.length !== 2 || value[0] === value[1]) return text;
  for (let digits = precision; digits <= 12; digits += 1) {
    text = formatResultValue(value, digits);
    if (formatResultValue(value[0], digits) !== formatResultValue(value[1], digits)) break;
  }
  return text;
}

function compared(error: number, tolerance: number): string {
  if (error === tolerance) return "equal to";
  return error < tolerance ? "smaller than" : "larger than";
}

/** The final value, in the double box once the method has converged. */
export function AnswerBox({ response, precision = 6, small = false }: ResultPanelProps & { small?: boolean }) {
  const main = mainResult(response.result);
  if (!main) return <p className="text-ink-muted">No final value was produced.</p>;

  const converged = response.status === "converged";
  const text = formatResultValue(main.value, precision);
  const label = converged ? humanize(main.key) : "Last estimate";
  const named =
    typeof main.value === "object" && main.value !== null && !Array.isArray(main.value);
  const length = `${label} = ${text}`.length;
  return (
    <div className="answer-fit">
      <div className={converged ? "answer-box" : ""}>
        <p
          style={{ "--answer-length": length } as CSSProperties}
          className={`flex flex-wrap items-baseline gap-x-2 font-bold text-ink ${
            small || length > 48 || isTabular(main.value) ? "text-xl" : "answer-size"
          }`}
        >
          {/* Named values such as "x1 = 1" need no label of their own. */}
          {(!named || !converged) && (
            <span className="font-serif">{named ? `${label}:` : `${label} =`}</span>
          )}
          <span className="max-w-full break-words font-mono tabular-nums">
            {isTabular(main.value) ? (
              <ResultValue value={main.value} precision={precision} />
            ) : (
              <NumberText text={text} />
            )}
          </span>
        </p>
      </div>
      {!small && <CopyButton text={text} label="Copy answer" className="no-print -ml-2.5 mt-1" />}
    </div>
  );
}

/** The answer, how the run ended, and the other values the solver returned. */
export function ResultPanel({ response, tolerance, precision = 6 }: ResultPanelProps) {
  const { result, errors, warnings } = response;
  const main = mainResult(result);
  const status = STATUS[response.status];
  const iterations = typeof result.iterations === "number" ? result.iterations : null;
  const error = errors.absolute;

  const others = Object.entries(result).filter(
    ([key, value]) =>
      key !== main?.key && key !== "iterations" && value !== null && value !== undefined,
  );
  if (errors.relative_percent !== null && errors.relative_percent !== undefined) {
    others.push(["Relative error in %", errors.relative_percent]);
  }
  if (errors.order_of_convergence !== null && errors.order_of_convergence !== undefined) {
    others.push(["Order of convergence", errors.order_of_convergence]);
  }

  return (
    <div className="space-y-4">
      <AnswerBox response={response} precision={precision} />

      <div role="status" className="space-y-1">
        <p className={`flex items-center gap-2 font-semibold ${status.tone}`}>
          <Icon name={status.icon} size={17} className="shrink-0" />
          {status.text}
          {iterations !== null && ` after ${iterations} iteration${iterations === 1 ? "" : "s"}`}
        </p>
        {typeof error === "number" && (
          <p className="text-sm text-ink">
            Error <NumberText text={shortNumber(error, 3)} />
            {tolerance !== undefined && (
              <>
                {`, ${compared(error, tolerance)} the tolerance `}
                <NumberText text={shortNumber(tolerance, 3)} />
              </>
            )}
          </p>
        )}
      </div>

      {warnings.length > 0 && (
        <ul aria-live="polite" className="space-y-1.5">
          {warnings.map((warning) => (
            <li key={warning} className="reading flex items-start gap-2 text-warning">
              <Icon name="alert" size={16} className="mt-1.5 shrink-0" />
              <span>
                <MathText text={warning} />
              </span>
            </li>
          ))}
        </ul>
      )}

      {others.length > 0 && (
        <dl className="grid gap-x-8 gap-y-2 text-sm @[40rem]/workspace:grid-cols-2">
          {others.map(([key, value]) => (
            <div key={key} className={isTabular(value) ? "col-span-full" : ""}>
              <dt className="text-ink-muted">{humanize(key)}</dt>
              <dd className="break-words font-mono font-medium tabular-nums text-ink">
                {typeof value === "string" ? (
                  <MathText text={value} />
                ) : isTabular(value) ? (
                  <ResultValue value={value} precision={precision} />
                ) : (
                  <NumberText text={formatDistinct(value, precision)} />
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
