/**
 * DataTable: accessible comparison / ledger table (Interfaze benchmark table).
 * Caption, row headers, Geist Mono tabular figures in numeric columns, an
 * optional highlighted column (our own column, accent tint ~8%), bold cells,
 * refused rows in alarm rose, and horizontal scroll inside a hairline frame on
 * narrow screens (the frame edge stays visible; the region is keyboard-scrollable).
 *
 *   <DataTable
 *     caption="Balance checks on the synthetic set (synthetic data)"
 *     columns={[
 *       { key: "file", label: "File" },
 *       { key: "rows", label: "Rows", numeric: true },
 *       { key: "openbooks", label: "Open Books", numeric: true, highlight: true },
 *       { key: "other", label: "Generic OCR", numeric: true },
 *     ]}
 *     rows={[
 *       { cells: { file: "hdfc-sample.pdf", rows: "142", openbooks: "Tied", other: "Not checked" }, strong: ["openbooks"] },
 *       { cells: { file: "tampered-twin.pdf", rows: "142", openbooks: "BALANCE_MISMATCH", other: "Passed" }, tone: "unmatched" },
 *     ]}
 *     footnote="Bold marks the leader in each row."
 *   />
 *
 * columns[].numeric   right-aligned Geist Mono tabular figures.
 * columns[].highlight tints the whole column (header + cells).
 * rowHeaderKey        column rendered as <th scope="row"> (defaults to the first column).
 * rows[].strong       column keys rendered bold in that row (the row's leader).
 * rows[].tone         "unmatched" marks a refused row (rose text on the row header + tint).
 * captionVisible      false keeps the caption for screen readers only (default true).
 * minWidth            CSS width below which the table scrolls (default "36rem").
 */
import { useId, type ReactNode } from "react";
import styles from "./data-table.module.css";

export type DataTableColumn = {
  key: string;
  label: ReactNode;
  numeric?: boolean;
  highlight?: boolean;
  /** Optional CSS width, e.g. "30%". */
  width?: string;
};

export type DataTableRow = {
  key?: string;
  cells: Record<string, ReactNode>;
  strong?: string[];
  tone?: "unmatched";
};

export type DataTableProps = {
  caption: ReactNode;
  captionVisible?: boolean;
  columns: DataTableColumn[];
  rows: DataTableRow[];
  rowHeaderKey?: string;
  footnote?: ReactNode;
  minWidth?: string;
  className?: string;
};

export function DataTable({
  caption,
  captionVisible = true,
  columns,
  rows,
  rowHeaderKey,
  footnote,
  minWidth = "36rem",
  className,
}: DataTableProps) {
  const captionId = useId();
  const headerKey = rowHeaderKey ?? columns[0]?.key;

  const cellClass = (column: DataTableColumn, strong: boolean) =>
    [column.numeric ? `${styles.numeric} site-mono` : "", column.highlight ? styles.highlight : "", strong ? styles.strong : ""]
      .filter(Boolean)
      .join(" ");

  return (
    <figure className={[styles.figure, className].filter(Boolean).join(" ")}>
      <div className={styles.scroller} role="region" aria-labelledby={captionId} tabIndex={0}>
        <table className={styles.table} style={{ minWidth }}>
          <caption id={captionId} className={captionVisible ? styles.caption : "sr-only"}>
            {caption}
          </caption>
          <thead>
            <tr>
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  style={column.width ? { width: column.width } : undefined}
                  className={[column.numeric ? styles.numeric : "", column.highlight ? styles.highlightHead : ""].filter(Boolean).join(" ")}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={row.key ?? rowIndex} className={row.tone === "unmatched" ? styles.unmatched : undefined}>
                {columns.map((column) => {
                  const strong = row.strong?.includes(column.key) ?? false;
                  const content = row.cells[column.key] ?? "—";
                  return column.key === headerKey ? (
                    <th key={column.key} scope="row" className={`${styles.rowHead} ${cellClass(column, strong)}`}>
                      {content}
                    </th>
                  ) : (
                    <td key={column.key} className={cellClass(column, strong)}>
                      {content}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footnote ? <figcaption className={styles.footnote}>{footnote}</figcaption> : null}
    </figure>
  );
}
