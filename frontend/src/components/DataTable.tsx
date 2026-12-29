import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { useScrollEdges } from "../hooks/useScrollEdges";
import { toast } from "../store/toast";
import type { DataTable as DataTableType, SolveResponse } from "../types/api";
import { copyText, downloadText, slugify } from "../utils/download";
import { formatCell, tableToCsv } from "../utils/format";
import { lockedLength, lockingColumns } from "../utils/lockedDigits";
import {
  cellLabel,
  cellNumber,
  columnFormat,
  formatTableNumber,
  isMarked,
} from "../utils/tableFormat";
import { ui } from "../utils/ui";
import { tableExtras, tableNames } from "../utils/tableShape";
import { ColumnName } from "./ColumnName";
import { CopyButton } from "./CopyButton";
import { LatexView } from "./LatexView";
import { NumberText } from "./NumberText";
import { Icon } from "./ui/Icon";
import { EdgeShadows } from "./ui/ScrollBox";
import { usePrinting } from "../utils/print";

interface DataTableProps {
  table: DataTableType;
  /** Decimal places used when rendering numeric cells. */
  precision?: number;
  /** Lets the table mark the digits that already match the answer. */
  response?: Pick<SolveResponse, "status" | "result">;
  /** The row of the chosen step. */
  activeRow?: number;
  /** Rows that have a step, with what selecting them does. */
  onSelectRow?: (row: number) => void;
  linkedRows?: ReadonlySet<number>;
}

/** Longer tables show their first and last rows, with a button for the rest. */
const MAX_ROWS = 25;
const FIRST_ROWS = 15;
const LAST_ROWS = 5;

/** Room for " × 10⁻¹⁰" after the digits, so that the decimal points still line up. */
const POWER_WIDTH = "w-[3.25rem]";

const ERROR_COLUMN = /^(Error|Largest change)/;

/** The length of an error bar from 0.04 to 1, on a logarithmic scale. */
function errorScale(table: DataTableType, column: number): ((value: number) => number) | null {
  if (!ERROR_COLUMN.test(table.columns[column].trim())) return null;
  const logs = table.rows
    .map((row) => cellNumber(row[column]))
    .filter((value): value is number => value !== null && value !== 0)
    .map((value) => Math.log10(Math.abs(value)));
  const low = Math.min(...logs);
  const high = Math.max(...logs);
  if (logs.length < 2 || high === low) return null;
  return (value) =>
    value === 0 ? 0 : 0.04 + (0.96 * (Math.log10(Math.abs(value)) - low)) / (high - low);
}

/** Every value of the run: aligned decimals, sticky axes, copyable cells and CSV. */
export function DataTable({
  table,
  precision = 6,
  response,
  activeRow,
  onSelectRow,
  linkedRows,
}: DataTableProps) {
  const [showAll, setShowAll] = useState(false);
  const printing = usePrinting();
  const csv = useMemo(() => tableToCsv(table, precision), [table, precision]);
  const names = useMemo(() => tableNames(table), [table]);
  const columns = useMemo(() => {
    const locking = response ? lockingColumns(table, response) : new Map<number, number>();
    return names.columns.map((name, index) => {
      const format = columnFormat(table, index, precision);
      const answer = locking.get(index);
      return {
        name,
        format,
        answer: answer === undefined ? null : formatTableNumber(answer, format).digits,
        bar: errorScale(table, index),
        marks: table.rows.some((row) => isMarked(row[index])),
      };
    });
  }, [table, names, precision, response]);
  const { boundary, total: sum } = useMemo(() => tableExtras(table), [table]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const edges = useScrollEdges(scrollRef);

  const total = table.rows.length;
  const hidden =
    total > MAX_ROWS &&
    !showAll &&
    !printing &&
    !(activeRow !== undefined && isHidden(activeRow, total));

  // Bring the row of the chosen step into view inside the table, not the page.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || activeRow === undefined) return;
    const row = el.querySelector<HTMLElement>(`tr[data-row="${activeRow}"]`);
    if (!row) return;
    const head = el.querySelector("thead")?.offsetHeight ?? 0;
    const top = row.offsetTop - head;
    const bottom = row.offsetTop + row.offsetHeight - el.clientHeight;
    if (el.scrollTop > top) el.scrollTop = top;
    else if (el.scrollTop < bottom) el.scrollTop = bottom;
  }, [activeRow]);

  /** Copy a single row as tab-separated text. */
  function copyRow(rowIndex: number): void {
    const row = table.rows[rowIndex];
    if (!row) return;
    const text = row.map((cell) => formatCell(cell, precision)).join("\t");
    void copyText(text);
    toast({ tone: "success", title: "Row copied", duration: 2000 });
  }

  function renderRow(row: DataTableType["rows"][number], rowIndex: number): ReactNode {
    const linked = linkedRows?.has(rowIndex) ?? false;
    const active = rowIndex === activeRow;
    return (
      <tr
        key={rowIndex}
        data-row={rowIndex}
        aria-selected={active || undefined}
        onDoubleClick={() => copyRow(rowIndex)}
        className={active ? "bg-accent-soft" : rowIndex % 2 === 1 ? "bg-surface-2" : "bg-surface"}
      >
        {columns.map(({ name, format, answer, bar, marks }, cellIndex) => {
          const cell = row[cellIndex];
          const value = cellNumber(cell);
          const first = cellIndex === 0;
          const base = `whitespace-nowrap border-b border-line px-2.5 py-1 font-mono tabular-nums ${
            format.numeric ? "text-right" : "text-left"
          } ${first ? "sticky left-0 z-10 bg-inherit font-bold" : ""} ${
            first && active ? "shadow-[inset_4px_0_0_0_var(--color-accent)]" : ""
          }`;
          if (first && linked) {
            return (
              <td key={cellIndex} className={base}>
                <button
                  type="button"
                  onClick={() => onSelectRow?.(rowIndex)}
                  aria-label={`Go to the working of ${name} ${formatCell(cell, precision)}`}
                  title="Go to this step"
                  className="cell-copy w-full rounded-sm text-right font-bold text-accent underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {formatCell(cell, precision)}
                </button>
              </td>
            );
          }
          const number = value === null ? null : formatTableNumber(value, format);
          // A triangle, such as a difference table, has cells that stay empty.
          if (cell === "" || cell === undefined) return <td key={cellIndex} className={base} />;
          return (
            <td
              key={cellIndex}
              className={`${base} ${boundary(rowIndex, cellIndex) ? "bg-warning-soft" : ""}`}
            >
              <CellCopy
                text={formatCell(cell, precision)}
                spoken={number ? cellLabel(number) : undefined}
                column={name}
                right={format.numeric}
              >
                {number ? (
                  <>
                    <Digits
                      digits={number.digits}
                      answer={number.power === null ? answer : null}
                    />
                    {format.powers && (
                      <span className={`inline-block text-left text-2xs ${POWER_WIDTH}`}>
                        {number.power !== null && (
                          <>
                            {"\u00a0×\u00a010"}
                            <sup>{String(number.power).replace("-", "−")}</sup>
                          </>
                        )}
                      </span>
                    )}
                    {marks && (
                      <span className="inline-block w-3 text-left">{isMarked(cell) && "*"}</span>
                    )}
                    {bar && value !== null && (
                      <span
                        aria-hidden="true"
                        className="screen-only ml-1 inline-block h-2.5 w-16 align-middle"
                      >
                        <span
                          className="block h-full bg-[color:var(--error-bar)]"
                          style={{ width: `${bar(value) * 100}%` }}
                        />
                      </span>
                    )}
                  </>
                ) : (
                  <TextCell text={formatCell(cell, precision)} />
                )}
              </CellCopy>
            </td>
          );
        })}
      </tr>
    );
  }

  const locks = columns.some(({ answer }) => answer !== null);
  const bars = columns.some(({ bar }) => bar !== null);
  const marked = columns.some(({ marks }) => marks);

  return (
    <section data-testid="data-table">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h3 className="font-serif text-lg font-bold text-ink">
          <ColumnName name={names.title} />
        </h3>
        <div className="no-print flex flex-wrap items-center">
          <CopyButton text={csv} label="Copy table" />
          <button
            type="button"
            onClick={() => {
              downloadText(`${slugify(table.title)}.csv`, csv, "text/csv");
              toast({
                tone: "success",
                title: "Table downloaded",
                message: `${table.title} saved as CSV.`,
                duration: 3000,
              });
            }}
            className={ui.btnGhost}
          >
            <Icon name="download" size={13} />
            Download CSV
          </button>
        </div>
      </header>

      {(locks || bars || marked || boundary.shown) && (
        <p className="mb-2 text-sm text-ink-muted">
          {locks && (
            <>
              <strong className="digits-set">Strong digits</strong> already match the final
              answer.{" "}
            </>
          )}
          {bars && (
            <span className="screen-only">The bars show the error on a logarithmic scale.</span>
          )}
          {marked && "An asterisk marks the entries that are used."}
          {boundary.shown && "The shaded cells are the given boundary and starting values."}
        </p>
      )}

      <div className="relative isolate w-fit max-w-full">
        <EdgeShadows edges={edges} />
        <div
          ref={scrollRef}
          role="region"
          aria-label={`${table.title} table`}
          tabIndex={0}
          className="plain table-scroll relative overflow-auto border border-line scroll-slim focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
        >
          <table className="border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                {columns.map(({ name, format, bar, marks }, columnIndex) => (
                  <th
                    key={name}
                    scope="col"
                    className={`sticky top-0 z-20 whitespace-nowrap border-b-2 border-line-strong bg-surface-2 px-2.5 py-2 font-semibold text-ink ${
                      format.numeric ? "text-right" : "text-left"
                    } ${columnIndex === 0 ? "left-0 !z-30" : ""}`}
                  >
                    <ColumnName name={name} />
                    {format.powers && <span className={`inline-block ${POWER_WIDTH}`} />}
                    {marks && <span className="inline-block w-3" />}
                    {bar && <span className="screen-only ml-1 inline-block w-16" />}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {hidden ? (
                <>
                  {table.rows.slice(0, FIRST_ROWS).map(renderRow)}
                  <tr>
                    <td
                      colSpan={columns.length}
                      className="border-b border-line bg-surface px-2.5 py-1 text-ink-muted"
                    >
                      <span className="sticky left-2.5">
                        {total - FIRST_ROWS - LAST_ROWS} more rows
                      </span>
                    </td>
                  </tr>
                  {table.rows
                    .slice(-LAST_ROWS)
                    .map((row, index) => renderRow(row, total - LAST_ROWS + index))}
                </>
              ) : (
                table.rows.map(renderRow)
              )}
            </tbody>
            {sum && (
              <tfoot>
                <tr className="bg-surface-2 font-bold">
                  <th scope="row" colSpan={sum.column} className="px-2.5 py-1.5 text-right">
                    Total
                  </th>
                  <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">
                    {formatTableNumber(sum.value, columns[sum.column].format).digits.replace("-", "−")}
                    {columns[sum.column].format.powers && (
                      <span className={`inline-block ${POWER_WIDTH}`} />
                    )}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {total > MAX_ROWS && (
        <button
          type="button"
          onClick={() => setShowAll((value) => !value)}
          className={`${ui.btn} no-print mt-3`}
        >
          {hidden ? `Show all ${total} rows` : "Show fewer rows"}
        </button>
      )}
    </section>
  );
}

function isHidden(row: number, total: number): boolean {
  return row >= FIRST_ROWS && row < total - LAST_ROWS;
}

/** A number whose leading digits stand out once they match the answer. */
function Digits({ digits, answer }: { digits: string; answer: string | null }) {
  const shown = digits.replace("-", "−");
  if (answer === null) return shown;
  const length = lockedLength(digits, answer);
  return (
    <>
      <span className="sr-only">{shown}</span>
      <span aria-hidden="true">
        <span className="digits-set">{shown.slice(0, length)}</span>
        <span className="digits-open">{shown.slice(length)}</span>
      </span>
    </>
  );
}

/** A cell in words. Some solvers send a formula, which has to be typeset. */
function TextCell({ text }: { text: string }) {
  if (/\\[A-Za-z]/.test(text)) return <LatexView latex={text} />;
  // Row operations, such as "R2 <- R2 - 2R1" and "R1 <-> R2".
  return <NumberText text={text.replace(/<->/g, "↔").replace(/<-/g, "←")} />;
}

interface CellCopyProps {
  text: string;
  /** The number as shown, in one piece: marked digits would be read as two numbers. */
  spoken?: string;
  column: string;
  right: boolean;
  children: ReactNode;
}

/** A cell that can be copied with one click, while remaining readable as text. */
function CellCopy({ text, spoken, column, right, children }: CellCopyProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  async function handleCopy(): Promise<void> {
    if (!(await copyText(text))) return;
    setCopied(true);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={copied ? `${column} value copied` : `Copy ${column} value ${spoken ?? text}`}
      title={copied ? "Copied" : `Copy ${column}`}
      className={`cell-copy w-full rounded-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${
        right ? "text-right" : "text-left"
      } ${copied ? "text-success" : ""}`}
    >
      {children}
    </button>
  );
}
