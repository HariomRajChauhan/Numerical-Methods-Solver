import { formatCell, formatResultValue } from "../utils/format";

interface ResultValueProps {
  value: unknown;
  precision?: number;
}

/** Whether a result needs more room than one line of a card. */
// eslint-disable-next-line react-refresh/only-export-components
export function isTabular(value: unknown): value is object[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((row) => typeof row === "object" && row !== null)
  );
}

/** One result: matrices and lists of records as a small table, the rest as text. */
export function ResultValue({ value, precision = 6 }: ResultValueProps) {
  if (!isTabular(value)) return formatResultValue(value, precision);

  const columns = value.every(Array.isArray) ? null : Object.keys(value[0]);
  return (
    <div className="overflow-x-auto scroll-slim">
      <table className="text-left text-xs">
        {columns && (
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column} scope="col" className="pr-4 pb-1 font-medium text-ink-muted">
                  {column.replace(/_/g, " ")}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {value.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {Object.values(row).map((cell, cellIndex) => (
                <td key={cellIndex} className="whitespace-nowrap py-0.5 pr-4">
                  {formatCell(cell, precision)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
