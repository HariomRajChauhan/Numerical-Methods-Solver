import type { CSSProperties } from "react";

import { useExpressionLatex } from "../hooks/useExpressionLatex";
import type { SolveResponse, SolveStatus } from "../types/api";
import {
  type Answer,
  type AnswerEntry,
  formatDistinct,
  humanize,
  isNumberMatrix,
  mainAnswer,
  otherValues,
  valuesLatex,
} from "../utils/answer";
import { shortNumber } from "../utils/format";
import { symbolLatex } from "../utils/symbols";
import { CopyButton } from "./CopyButton";
import { LatexView } from "./LatexView";
import { MathText } from "./MathText";
import { NumberText } from "./NumberText";
import { isTabular, ResultValue } from "./ResultValue";
import { Icon, type IconName } from "./ui/Icon";
import { ScrollBox } from "./ui/ScrollBox";

interface ResultPanelProps {
  response: SolveResponse;
  /** The solved problem, which names the integral or the end point of the answer. */
  inputs?: Record<string, unknown>;
  /** The tolerance the student asked for, to judge the error against. */
  tolerance?: number;
  precision?: number;
}

const STATUS: Record<SolveStatus, { icon: IconName; tone: string; text: string }> = {
  converged: { icon: "check", tone: "text-success", text: "Converged" },
  max_iter: { icon: "alert", tone: "text-warning", text: "Stopped at the iteration limit" },
  diverged: { icon: "alert", tone: "text-warning", text: "Diverged" },
  failed: { icon: "alert", tone: "text-danger", text: "Not solved" },
};

/** A method can also fail on a problem that has a solution, such as at a zero pivot. */
function failedText(classification: unknown): string {
  if (classification === "infinite") return "Infinitely many solutions";
  return classification === "none" ? "No solution" : "Not solved";
}

/** More entries than this are written as a list in columns, not as one large line. */
const MAX_LARGE_ENTRIES = 1;

function compared(error: number, tolerance: number): string {
  if (error === tolerance) return "equal to";
  return error < tolerance ? "smaller than" : "larger than";
}

/** Roughly how many characters wide a piece of LaTeX is. */
function latexWidth(latex: string): number {
  return latex.replace(/\\text|\\[a-zA-Z]+/g, "x").replace(/[{}^_\\\s]/g, "").length;
}

function EntryName({ entry }: { entry: AnswerEntry }) {
  return (
    <span className="font-serif">
      {entry.label}
      {entry.label && entry.latex && " "}
      {entry.latex && <LatexView latex={entry.latex} />}
      {" ="}
    </span>
  );
}

function EntryValue({ entry }: { entry: AnswerEntry }) {
  if (entry.valueLatex) return <LatexView latex={entry.valueLatex} />;
  return (
    <span className="max-w-full break-words font-mono tabular-nums">
      <NumberText text={entry.value ?? ""} />
    </span>
  );
}

/** An integral with its function, or a fitted equation: both need the typeset expression. */
function ExpressionAnswer({ answer }: { answer: Answer }) {
  const { role, text } = answer.expression ?? { role: "equation", text: "" };
  const [left, right] = role === "equation" && text.includes("=") ? text.split("=") : ["", text];
  const { latex } = useExpressionLatex(right.trim());

  if (role === "equation") {
    return latex ? (
      <LatexView latex={`${left.trim() ? `${left.trim()} = ` : ""}${latex}`} />
    ) : (
      <span className="font-mono">{text}</span>
    );
  }
  const entry = answer.entries[0];
  const integral = `\\displaystyle ${entry.latex} ${latex || "f(x)"}\\,dx`;
  return (
    <>
      <EntryName entry={{ latex: integral }} />
      <EntryValue entry={entry} />
    </>
  );
}

/** The final value, in the double box once the method has converged. */
export function AnswerBox({
  response,
  inputs,
  precision = 6,
  small = false,
}: ResultPanelProps & { small?: boolean }) {
  const answer = mainAnswer(response, inputs, precision);
  if (!answer) {
    return response.status === "failed" ? null : (
      <p className="text-ink-muted">No final value was produced.</p>
    );
  }

  const converged = response.status === "converged";
  const { entries, expression, columns } = answer;
  const list = entries.length > MAX_LARGE_ENTRIES && !entries.some((entry) => entry.valueLatex);
  const tall = entries.some((entry) => entry.valueLatex) || expression !== undefined;
  const length = expression
    ? expression.text.length + (entries[0]?.value?.length ?? 0) + 8
    : `${converged || entries[0].latex ? (entries[0].label ?? "") : "Last estimate"}${latexWidth(entries[0].latex ?? "")} = ${entries[0].value ?? ""}`
        .length;
  const large = !small && !list && !tall;

  let body;
  if (list) {
    body = (
      <ul
        className={columns ? "answer-grid" : "answer-list"}
        style={columns ? ({ "--answer-columns": columns } as CSSProperties) : undefined}
      >
        {entries.map((entry, index) => (
          <li key={index} className="flex flex-wrap items-baseline gap-x-2">
            <EntryName entry={entry} />
            <EntryValue entry={entry} />
          </li>
        ))}
      </ul>
    );
  } else {
    body = (
      <p
        style={{ "--answer-length": length } as CSSProperties}
        className={`flex flex-wrap items-center gap-x-2 gap-y-2 ${
          large ? "answer-size !items-baseline" : ""
        }`}
      >
        {expression ? (
          <ExpressionAnswer answer={answer} />
        ) : (
          entries.map((entry, index) => (
            <span key={index} className="flex flex-wrap items-center gap-x-2 [&:not(:last-child)]:mr-4">
              <EntryName entry={converged || entry.latex ? entry : { label: "Last estimate" }} />
              <EntryValue entry={entry} />
            </span>
          ))
        )}
      </p>
    );
  }

  const estimate = !converged && (list || tall || entries[0]?.latex);
  return (
    <div className="answer-fit">
      <div
        className={`font-bold text-ink ${converged ? "answer-box" : ""} ${
          large ? "" : small ? "text-lg" : "text-xl"
        }`}
      >
        {estimate && <p className="mb-1 font-serif text-lg">Last estimate</p>}
        <ScrollBox label="Answer">{body}</ScrollBox>
      </div>
      {!small && (
        <CopyButton text={answer.text} label="Copy answer" className="no-print -ml-2.5 mt-1" />
      )}
    </div>
  );
}

/** The name of a value: `h` and `x_end` as symbols, other names in words. */
function ValueName({ name }: { name: string }) {
  const symbol = symbolLatex(name);
  return symbol ? <LatexView latex={symbol} /> : humanize(name);
}

function OtherValue({ value, precision }: { value: unknown; precision: number }) {
  if (isNumberMatrix(value)) {
    return (
      <ScrollBox label="Matrix">
        <LatexView latex={valuesLatex(value, precision)} />
      </ScrollBox>
    );
  }
  if (isTabular(value)) return <ResultValue value={value} precision={precision} />;
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "string") return <MathText text={value} />;
  return <NumberText text={formatDistinct(value, precision)} />;
}

/** The answer, how the run ended, and the other values the solver returned. */
export function ResultPanel({ response, inputs, tolerance, precision = 6 }: ResultPanelProps) {
  const { result, errors, warnings } = response;
  const answer = mainAnswer(response, inputs, precision);
  const status = STATUS[response.status];
  const iterations = typeof result.iterations === "number" ? result.iterations : null;
  // A direct method has nothing to converge: it is simply solved.
  const direct = response.status === "converged" && iterations === null;
  const error = errors.absolute;
  // A run can converge with an error above its tolerance, when the error is the
  // distance to the exact solution. Comparing the two would then mislead.
  const comparable =
    typeof error === "number" &&
    tolerance !== undefined &&
    iterations !== null &&
    (response.status !== "converged" || error <= tolerance);

  const others = otherValues(result, answer);
  const known = new Set(others.map(([key]) => key));
  if (typeof errors.relative_percent === "number" && !known.has("relative_error_percent")) {
    others.push(["Relative error in %", errors.relative_percent]);
  }
  if (typeof errors.order_of_convergence === "number" && !known.has("estimated_order")) {
    others.push(["Order of convergence", errors.order_of_convergence]);
  }

  return (
    <div className="space-y-4">
      <AnswerBox response={response} inputs={inputs} precision={precision} />

      <div role="status" className="space-y-1">
        <p className={`flex items-center gap-2 font-semibold ${status.tone}`}>
          <Icon name={status.icon} size={17} className="shrink-0" />
          {direct
            ? "Solved"
            : response.status === "failed"
              ? failedText(result.classification)
              : status.text}
          {iterations !== null &&
            iterations > 0 &&
            ` after ${iterations} iteration${iterations === 1 ? "" : "s"}`}
        </p>
        {typeof error === "number" && (
          <p className="text-sm text-ink">
            Error <NumberText text={shortNumber(error, 3)} />
            {comparable && (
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
            <div
              key={key}
              className={`min-w-0 ${isTabular(value) && !isNumberMatrix(value) ? "col-span-full" : ""}`}
            >
              <dt className="text-ink-muted">
                <ValueName name={key} />
              </dt>
              <dd className="break-words font-mono font-medium tabular-nums text-ink">
                <OtherValue value={value} precision={precision} />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
