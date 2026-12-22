/**
 * Key/value rows with hairline separators (a <dl>). Values are Geist Mono with
 * tabular figures by default, because they are figures, limits or identifiers.
 *
 *   <KVList rows={[
 *     { key: "Opening balance", value: "₹1,24,500.00" },
 *     { key: "Closing balance", value: "₹98,210.40", tone: "accent" },
 *     { key: "Row 14", value: "BALANCE_MISMATCH", tone: "unmatched" },
 *     { key: "Runs on", value: "Your machine", mono: false },
 *   ]} />
 *
 * rows[].mono   default true; set false for prose values.
 * rows[].tone   "default" | "accent" (tied / released) | "unmatched" (refused row only).
 * size          "sm" (13px, spec cards) | "md" (15px, standalone lists). Default "sm".
 */
import type { ReactNode } from "react";
import styles from "./kv-list.module.css";

export type KVRow = {
  key: ReactNode;
  value: ReactNode;
  mono?: boolean;
  tone?: "default" | "accent" | "unmatched";
};

export type KVListProps = {
  rows: KVRow[];
  size?: "sm" | "md";
  className?: string;
};

export function KVList({ rows, size = "sm", className }: KVListProps) {
  return (
    <dl className={[styles.list, styles[size], className].filter(Boolean).join(" ")}>
      {rows.map((row, index) => (
        <div className={styles.row} key={index}>
          <dt className={styles.key}>{row.key}</dt>
          <dd
            className={[
              styles.value,
              row.mono === false ? "" : "site-mono",
              row.tone && row.tone !== "default" ? styles[row.tone] : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
