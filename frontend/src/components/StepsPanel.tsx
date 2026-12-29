import {
  memo,
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useReducedMotion } from "../hooks/useReducedMotion";
import { toast } from "../store/toast";
import type { DataTable, LabeledLatex, Step } from "../types/api";
import { copyText } from "../utils/download";
import { formatCell } from "../utils/format";
import type { GivenItem } from "../utils/problem";
import { stepNumber, type StepLink } from "../utils/stepLink";
import { columnFormat, cellNumber, formatTableNumber } from "../utils/tableFormat";
import { ui } from "../utils/ui";
import { workingBlocks } from "../utils/workingLines";
import { ColumnName } from "./ColumnName";
import { CopyButton } from "./CopyButton";
import { GivenList } from "./GivenList";
import { IterationPlayer } from "./IterationPlayer";
import { LatexView } from "./LatexView";
import { MathText } from "./MathText";
import { NumberText } from "./NumberText";
import { Icon } from "./ui/Icon";
import { ScrollBox } from "./ui/ScrollBox";

interface StepsPanelProps {
  steps: Step[];
  /** The problem, shown before the first step. */
  given?: GivenItem[];
  formulas?: LabeledLatex[];
  /** Shown after the last step. */
  conclusion?: ReactNode;
  tables?: DataTable[];
  /** The table row of each step, where one exists. */
  links?: (StepLink | null)[];
  /** The chosen step, or null while none is chosen. */
  activeIndex?: number | null;
  onSelect?: (index: number) => void;
}

/** Numeric values introduced by a step, ignoring LaTeX subscript indices. */
function changedValues(step: Step, previous?: Step): string[] {
  if (!previous) return [];
  const current = numericTokens(step);
  const before = new Set(numericTokens(previous).map(Number));
  const seen = new Set<number>();
  return current
    .filter((token) => {
      const value = Number(token);
      if (!Number.isFinite(value) || before.has(value) || seen.has(value)) return false;
      seen.add(value);
      return true;
    })
    .slice(0, 4);
}

function numericTokens(step: Step): string[] {
  // A power of ten belongs to its number: `7.63 \times 10^{-6}` is one value, 7.63e-6.
  const latex = step.latex
    .replace(/_\{[^}]*\}/g, "")
    .replace(/(\d)\s*\\(?:times|cdot)\s*10\^(?:\{\s*(-?\d+)\s*\}|(\d))/g, "$1e$2$3");
  const matches = latex.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g) ?? [];
  return matches.filter((token) => {
    if (token.includes(".") || token.startsWith("-")) return true;
    return Math.abs(Number(token)) > 100;
  });
}

function stepToText(step: Step, number: number): string {
  const parts = [`${number}. ${step.title}`];
  if (step.latex) parts.push(`   ${step.latex}`);
  if (step.note) parts.push(`   (${step.note})`);
  return parts.join("\n");
}

/** The working as it is written in an exam: every step in full, open from the start. */
export function StepsPanel({
  steps,
  given = [],
  formulas = [],
  conclusion,
  tables = [],
  links = [],
  activeIndex: controlledIndex,
  onSelect,
}: StepsPanelProps) {
  const [ownIndex, setOwnIndex] = useState<number | null>(null);
  const [allOpen, setAllOpen] = useState(true);
  const listRef = useRef<HTMLOListElement>(null);
  const shouldScroll = useRef(false);
  const reducedMotion = useReducedMotion();
  const activeIndex = controlledIndex === undefined ? ownIndex : controlledIndex;

  const select = useCallback(
    (index: number) => {
      setOwnIndex(index);
      onSelect?.(index);
    },
    [onSelect],
  );

  useEffect(() => {
    if (!shouldScroll.current || activeIndex === null) return;
    shouldScroll.current = false;
    listRef.current?.children[activeIndex]?.scrollIntoView({
      behavior: reducedMotion ? "auto" : "smooth",
      block: "start",
    });
  }, [activeIndex, reducedMotion]);

  const asText = useMemo(
    () => steps.map((step, index) => stepToText(step, index + 1)).join("\n\n"),
    [steps],
  );
  // In an iterative method the margin shows the iteration, as the titles do.
  const iterative = useMemo(() => steps.some((step) => stepNumber(step.title)), [steps]);
  const partial = useMemo(() => {
    const linked = links.find((link) => link !== null);
    if (!linked) return null;
    const rows = tables[linked.table].rows.length;
    const shown = new Set(links.filter((link) => link !== null).map((link) => link.row)).size;
    // The starting values are a row without a step of their own.
    return rows - shown > 1 ? rows : null;
  }, [links, tables]);

  if (steps.length === 0) {
    return <p className="text-ink-muted">No working steps. This method gives only the result.</p>;
  }

  function toggleAll(): void {
    const open = !allOpen;
    listRef.current?.querySelectorAll("details").forEach((element) => {
      element.open = open;
    });
    setAllOpen(open);
  }

  return (
    <div>
      <div className="step-controls no-print plain flex flex-wrap items-center gap-x-4 gap-y-1 rounded-control border border-line px-2 py-1">
        <IterationPlayer
          steps={steps}
          activeIndex={activeIndex ?? 0}
          onChange={(index) => {
            shouldScroll.current = true;
            select(index);
          }}
          className="flex-1"
        />
      </div>

      <div className="no-print -ml-2.5 mb-4 flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={toggleAll}
          className={ui.btnGhost}
          aria-label={allOpen ? "Collapse all steps" : "Expand all steps"}
        >
          <Icon name={allOpen ? "chevronUp" : "chevronDown"} size={13} />
          {allOpen ? "Collapse all" : "Expand all"}
        </button>
        <CopyButton text={asText} label="Copy all steps" />
      </div>

      {partial !== null && (
        <p className="reading mb-5">
          The working shows selected steps. The table has all {partial} rows.
        </p>
      )}

      {given.length > 0 && (
        <div className="screen-only mb-6">
          <h3 className="font-serif text-lg font-bold text-ink">Given</h3>
          <GivenList items={given} className="mt-1 text-base" />
        </div>
      )}

      {formulas.length > 0 && (
        <div className="mb-6">
          <h3 className="font-serif text-lg font-bold text-ink">
            {formulas.length === 1 ? "Formula" : "Formulas"}
          </h3>
          <dl className="mt-1 space-y-1">
            {formulas.map((formula) => (
              <div
                key={formula.label}
                className="flex flex-wrap items-baseline gap-x-4 text-sm text-ink-muted"
              >
                <dt className="min-w-36">{formula.label}</dt>
                <dd className="max-w-full text-ink">
                  <ScrollBox label={formula.label} className="working">
                    <LatexView latex={`\\displaystyle ${formula.latex}`} />
                  </ScrollBox>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      <ol ref={listRef} className="list-none space-y-7">
        {steps.map((step, index) => {
          const link = links[index];
          return (
            <StepItem
              key={index}
              step={step}
              previous={steps[index - 1]}
              index={index}
              mark={iterative ? (stepNumber(step.title)?.number ?? null) : index + 1}
              active={index === activeIndex}
              table={link ? tables[link.table] : undefined}
              row={link?.row}
              onSelect={select}
            />
          );
        })}
      </ol>

      {conclusion && (
        <div className="mt-8">
          <h3 className="mb-2 font-serif text-lg font-bold text-ink">Conclusion</h3>
          {conclusion}
        </div>
      )}
    </div>
  );
}

interface StepItemProps {
  step: Step;
  previous?: Step;
  index: number;
  /** The number in the margin, or null for a step outside the iterations. */
  mark: number | null;
  active: boolean;
  table?: DataTable;
  row?: number;
  onSelect: (index: number) => void;
}

const StepItem = memo(function StepItem({
  step,
  previous,
  index,
  mark,
  active,
  table,
  row,
  onSelect,
}: StepItemProps) {
  const number = index + 1;
  const changed = changedValues(step, previous);
  const blocks = useMemo(() => workingBlocks(step.latex), [step.latex]);
  // "1. Identify the form" already carries its number, which stands in the margin.
  const title = step.title.replace(new RegExp(`^${number}\\.\\s+`), "");

  return (
    <li
      id={`step-${number}`}
      data-step={number}
      aria-current={active ? "step" : undefined}
      style={{ "--step": index } as CSSProperties}
      className="step-in relative list-none"
    >
      <a
        href={`#step-${number}`}
        onClick={(event) => {
          event.preventDefault();
          onSelect(index);
        }}
        aria-label={`Mark step ${number}: ${step.title}`}
        title="Mark this step and its table row"
        className="margin-number flex h-7 items-center justify-center"
      >
        <span
          className={`flex h-7 min-w-7 items-center justify-center rounded-control px-1 text-sm font-bold tabular-nums ${
            active ? "bg-accent-solid text-on-accent" : "text-accent"
          }`}
        >
          {mark ?? "•"}
        </span>
      </a>
      <details open className="group">
        <summary className="flex min-h-7 cursor-pointer list-none items-center gap-2 text-lg font-bold text-ink">
          <span className="min-w-0 flex-1 font-serif">
            <MathText text={title} />
          </span>
          <button
            type="button"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              void copyText(stepToText(step, number)).then((ok) => {
                if (ok) toast({ tone: "success", title: `Step ${number} copied`, duration: 2000 });
              });
            }}
            className="step-copy no-print shrink-0 rounded-control p-1.5 text-ink-subtle transition hover:bg-surface-2 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            aria-label={`Copy step ${number}`}
            title="Copy step"
          >
            <Icon name="copy" size={14} />
          </button>
          <Icon
            name="chevronDown"
            size={15}
            className="no-print shrink-0 text-ink-subtle transition group-open:rotate-180"
          />
        </summary>
        <div className="mt-1.5 space-y-2">
          {blocks.map((block, blockIndex) => (
            <ScrollBox key={blockIndex} label={`Working of step ${number}`} className="working">
              <LatexView latex={block} display />
            </ScrollBox>
          ))}
          {step.note && (
            <p className="reading">
              <MathText text={step.note} />
            </p>
          )}
          {changed.length > 0 && (
            <p className="text-sm text-ink-muted">
              New values{" "}
              <span className="font-mono text-ink">
                <NumberText text={changed.join(", ")} />
              </span>
            </p>
          )}
          {table && row !== undefined && <LinkedRow table={table} row={row} />}
        </div>
      </details>
    </li>
  );
});

/** The table row of a step in small form, so the working and the table can be compared. */
function LinkedRow({ table, row }: { table: DataTable; row: number }) {
  return (
    <dl className="screen-only plain flex w-fit max-w-full flex-wrap gap-x-5 gap-y-1 rounded-control border border-line px-3 py-1.5 text-2xs">
      {table.rows[row].map((cell, column) => {
        const value = cellNumber(cell);
        const parts = value === null ? null : formatTableNumber(value, columnFormat(table, column));
        const text = parts
          ? `${parts.digits}${parts.power === null ? "" : `e${parts.power}`}`
          : formatCell(cell);
        return (
          <div key={column} className="flex items-baseline gap-1.5">
            <dt className="text-ink-muted">
              <ColumnName name={table.columns[column]} />
            </dt>
            <dd className="font-mono text-ink">
              <NumberText text={text} />
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
