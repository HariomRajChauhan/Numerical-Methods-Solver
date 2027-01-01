import { type CSSProperties, type KeyboardEvent, useRef, useState } from "react";

import type { InputField } from "../types/api";
import { ui } from "../utils/ui";
import { KeypadToggle } from "./fields/MathKeypad";
import { NumericKeypad } from "./fields/NumericKeypad";
import { NUMERIC_KEYPAD_STORAGE_KEY, useKeypadInput } from "./fields/useKeypadInput";
import { ScrollBox } from "./ui/ScrollBox";

/** The right-hand side b, edited as the last column of the matrix. */
export interface RightSide {
  field: InputField;
  value: unknown;
  onChange: (value: unknown) => void;
  error?: string;
}

interface MatrixInputProps {
  field: InputField;
  value: unknown;
  onChange: (value: unknown) => void;
  error?: string;
  rightSide?: RightSide;
}

/** The entries of a vector, with blanks kept in their places while the student types. */
function toEntries(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((entry) => String(entry ?? ""));
  const text = String(value ?? "").trim();
  if (!text) return [];
  return text.split(/[,;]/.test(text) ? /[,;\n]/ : /\s+/).map((entry) => entry.trim());
}

function toMatrix(value: unknown, rows: number, cols: number): string[][] {
  if (Array.isArray(value) && value.length > 0 && Array.isArray(value[0])) {
    return (value as unknown[][]).map((row) => row.map((cell) => String(cell ?? "")));
  }
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => "0"));
}

/** Resizable grid of numeric cells for matrix inputs. */
export function MatrixInput({ field, value, onChange, error, rightSide }: MatrixInputProps) {
  const rows = field.rows ?? 3;
  const cols = field.cols ?? rows + 1;
  const matrix = toMatrix(value, rows, cols);
  const width = matrix[0]?.length ?? 0;
  const entries = rightSide ? toEntries(rightSide.value) : [];

  const activeRef = useRef<HTMLInputElement | null>(null);
  const [active, setActive] = useState<{ row: number; col: number } | null>(null);

  function cellAt(row: number, col: number): string {
    return (col === width ? entries[row] : matrix[row]?.[col]) ?? "";
  }

  /** The right side always has one entry for each row of the matrix. */
  function emitEntries(next: (string | undefined)[], count: number, filler: string): void {
    rightSide?.onChange(Array.from({ length: count }, (_, row) => next[row] ?? filler));
  }

  function emit(next: string[][]): void {
    onChange(next);
    if (next.length !== matrix.length) emitEntries(entries, next.length, "0");
  }

  function setCell(rowIndex: number, colIndex: number, cell: string): void {
    if (colIndex === width) {
      const next = [...entries];
      next[rowIndex] = cell;
      emitEntries(next, matrix.length, "");
      return;
    }
    const next = matrix.map((row) => [...row]);
    next[rowIndex][colIndex] = cell;
    onChange(next);
  }

  const activeValue = active ? cellAt(active.row, active.col) : "";
  const keypad = useKeypadInput(
    activeRef,
    activeValue,
    (next) => {
      if (active) setCell(active.row, active.col, next);
    },
    NUMERIC_KEYPAD_STORAGE_KEY,
  );

  const cellMap = useRef(new Map<string, HTMLInputElement>());

  function focusCell(row: number, col: number): void {
    const element = cellMap.current.get(`${row}:${col}`);
    element?.focus();
    element?.select();
  }

  function handleKeyDown(
    event: KeyboardEvent<HTMLInputElement>,
    row: number,
    col: number,
  ): void {
    const element = event.currentTarget;
    const atStart = element.selectionStart === 0 && element.selectionEnd === 0;
    const atEnd =
      element.selectionStart === element.value.length &&
      element.selectionEnd === element.value.length;
    switch (event.key) {
      case "ArrowUp":
        event.preventDefault();
        focusCell(row - 1, col);
        break;
      case "ArrowDown":
      case "Enter":
        event.preventDefault();
        focusCell(row + 1, col);
        break;
      case "ArrowLeft":
        if (atStart) {
          event.preventDefault();
          focusCell(row, col - 1);
        }
        break;
      case "ArrowRight":
        if (atEnd) {
          event.preventDefault();
          focusCell(row, col + 1);
        }
        break;
      default:
        break;
    }
  }

  function addRow(): void {
    emit([...matrix, Array.from({ length: width }, () => "0")]);
  }

  function removeRow(): void {
    if (matrix.length > 1) emit(matrix.slice(0, -1));
  }

  function addColumn(): void {
    emit(matrix.map((row) => [...row, "0"]));
  }

  function removeColumn(): void {
    if (width > 1) emit(matrix.map((row) => row.slice(0, -1)));
  }

  function renderCell(rowIndex: number, colIndex: number) {
    const cellKey = `${rowIndex}:${colIndex}`;
    const right = colIndex === width;
    return (
      <input
        key={colIndex}
        ref={(element) => {
          if (element) cellMap.current.set(cellKey, element);
          else cellMap.current.delete(cellKey);
        }}
        aria-label={
          right
            ? `${rightSide?.field.label} row ${rowIndex + 1}`
            : `${field.label} row ${rowIndex + 1} column ${colIndex + 1}`
        }
        aria-invalid={Boolean(right ? rightSide?.error : error)}
        type="text"
        inputMode="decimal"
        value={cellAt(rowIndex, colIndex)}
        onFocus={(event) => {
          activeRef.current = event.currentTarget;
          setActive({ row: rowIndex, col: colIndex });
        }}
        onChange={(event) => setCell(rowIndex, colIndex, event.target.value)}
        onKeyDown={(event) => handleKeyDown(event, rowIndex, colIndex)}
        className="matrix-cell"
      />
    );
  }

  const invalid = Boolean(error ?? rightSide?.error);
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        <div>
          <span className={ui.label}>{field.label}</span>
          {rightSide && (
            <span className="block text-sm text-ink-muted">
              {rightSide.field.label} after the line
            </span>
          )}
        </div>
        <div className="-mr-2.5 flex items-center">
          <button type="button" onClick={addRow} className={ui.btnGhost} title="Add row">
            + Row
          </button>
          <button type="button" onClick={removeRow} className={ui.btnGhost} title="Remove row">
            − Row
          </button>
          <button type="button" onClick={addColumn} className={ui.btnGhost} title="Add column">
            + Col
          </button>
          <button
            type="button"
            onClick={removeColumn}
            className={ui.btnGhost}
            title="Remove column"
          >
            − Col
          </button>
        </div>
      </div>

      <ScrollBox label={field.label} className="matrix-room pb-1">
        <div
          style={{ "--columns": width + (rightSide ? 1 : 0) } as CSSProperties}
          className={`matrix-brackets ${invalid ? "matrix-invalid" : ""}`}
        >
          {matrix.map((row, rowIndex) => (
            <div key={rowIndex} className="flex gap-1.5">
              {row.map((_, colIndex) => renderCell(rowIndex, colIndex))}
              {rightSide && <div className="matrix-right">{renderCell(rowIndex, width)}</div>}
            </div>
          ))}
        </div>
      </ScrollBox>

      <p className={ui.help}>
        {matrix.length} × {width} matrix. Use the arrow keys or Enter to move between cells.
      </p>
      <div className="-ml-2.5 mt-1">
        <KeypadToggle open={keypad.show} onToggle={keypad.toggle} />
      </div>
      {keypad.show && <NumericKeypad onAction={keypad.handleAction} />}
      {[error, rightSide?.error].map(
        (message, index) =>
          message && (
            <p key={index} role="alert" className={ui.error}>
              {message}
            </p>
          ),
      )}
      {[field.help, rightSide?.field.help].map(
        (help, index) =>
          help && (
            <p key={index} className={ui.help}>
              {help}
            </p>
          ),
      )}
    </div>
  );
}
