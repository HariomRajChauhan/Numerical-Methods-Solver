/**
 * Text shown for a vector or data-point field.
 *
 * Schema defaults and worked examples arrive as arrays (`[[0, 1], [1, 2]]`),
 * while typed values are plain text. `String()` would flatten the pairs into
 * `0,1,1,2`, so points are written one `x, y` pair per line instead.
 */
export function listText(value: unknown): string {
  if (!Array.isArray(value)) return String(value ?? "");
  return value.some(Array.isArray)
    ? value.map((row: unknown) => (Array.isArray(row) ? row.join(", ") : String(row))).join("\n")
    : value.join(", ");
}
