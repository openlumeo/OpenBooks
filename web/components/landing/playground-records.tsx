"use client";

import { useState } from "react";
import type { ReleasedDoc } from "@/lib/types";
import type { PlaygroundTab } from "./playground-data";
import type { Preview } from "./playground-examples";
import styles from "./playground.module.css";

export function Groups({ records }: { records: { source: string; data: unknown }[] }) {
  const [size, setSize] = useState(1);
  const count = Math.ceil(records.length / size);
  if (!count) return <p>No transaction rows in this file.</p>;
  return (
    <>
      <label>Rows per section{" "}
        <select value={size} onChange={(event) => setSize(Number(event.target.value))}>
          {[1, 2, 5, 10, 25].map((n) => <option key={n}>{n}</option>)}
        </select>
      </label>
      <span className="t-mono">{count} JSON sections · source references included</span>
      {Array.from({ length: Math.min(count, 12) }, (_, i) => (
        <details key={i} className={styles.json}>
          <summary>Section {i + 1} · {records[i * size]?.source}</summary>
          <pre>{JSON.stringify(records.slice(i * size, (i + 1) * size), null, 2)}</pre>
        </details>
      ))}
      {count > 12 && <small>Showing the first 12 sections.</small>}
      <button className={styles.sample} type="button" onClick={() => {
        const sections = Array.from({ length: count }, (_, i) => records.slice(i * size, (i + 1) * size));
        const url = URL.createObjectURL(new Blob([JSON.stringify(sections, null, 2)], { type: "application/json" }));
        const link = document.createElement("a");
        link.download = "openbooks-sections.json";
        link.href = url;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}>Download all sections</button>
    </>
  );
}

export function ParsedRows({ doc }: { doc: ReleasedDoc }) {
  return (
    <>
      <span className="t-mono">{doc.data.transactions.length} parsed rows · {doc.schema_version}</span>
      <div className={styles.json}><pre>{JSON.stringify(doc.data.transactions.slice(0, 10), null, 2)}</pre></div>
      {doc.data.transactions.length > 10 && <small>Previewing 10 rows.</small>}
    </>
  );
}

export function ExampleRows({ preview, tab }: { preview: Preview; tab: PlaygroundTab }) {
  const { template, columns, rows } = preview;
  const records = rows.map((data, i) => ({ source: "Line " + (i + 2), data }));
  const fields = tab === "extract" ? template.fields : columns;
  return (
    <>
      <div className={styles.head}><span>Local CSV preview</span><span>{template.label}</span></div>
      {tab === "classify" ? (
        <dl className={styles.rows}>
          {[["Layout", template.label], ["Matched by", "Column headers"], ["Data rows", rows.length], ["Columns", columns.length]].map(([key, value]) => (
            <div className={styles.row} key={key}><dt>{key}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      ) : tab === "split" ? <Groups records={records} /> : (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead><tr><th>Source</th>{fields.map((f) => <th key={f}>{f}</th>)}</tr></thead>
            <tbody>{records.slice(0, 20).map(({ data, source }) => (
              <tr key={source}><td>{source}</td>{fields.map((f) => <td key={f}>{data[f] || "—"}</td>)}</tr>
            ))}</tbody>
          </table>
          {rows.length > 20 && <small>First 20 rows shown.</small>}
        </div>
      )}
      <small>Illustrative layout · no engine verification</small>
    </>
  );
}
