import { useState } from "react";
import { TabList, tabIds } from "@/components/landing/tab-list";
import { batchSummary, columnsFor } from "@/lib/ledger";
import type { EngineDoc, ReleasedDoc } from "@/lib/types";
import type { DemoSample } from "./demo-data";
import styles from "./demo.module.css";

// Printed excerpt from server/openbooks_server/samples.zip, including the tampered twin.
// This is a preview of the input only. The engine supplies every result.
export function StatementPreview({ sample }: { sample: DemoSample | null }) {
  if (sample?.id !== "ok_bank_csv" && sample?.id !== "bad_bank_balance_break") {
    return <p className="site-muted">Ready to check. Select Run to see the result.</p>;
  }
  return (
    <table className={styles.preview}>
      <caption>Statement preview · rows 5–7</caption>
      <thead><tr><th>Date</th><th>Debit</th><th>Credit</th><th>Balance</th></tr></thead>
      <tbody>
        <tr><td>03/01</td><td>380.77</td><td>—</td><td>247.03</td></tr>
        <tr><td>04/01</td><td>—</td><td>494.51</td><td>741.54</td></tr>
        <tr><td>05/01</td><td>305.08</td><td>—</td><td>{sample.id === "ok_bank_csv" ? "436.46" : "436.47"}</td></tr>
      </tbody>
    </table>
  );
}

const tabs = ["Data", "Checks", "Evidence", "JSON"].map(label => ({ id: label, label }));

function Data({ doc }: { doc: ReleasedDoc }) {
  return doc.data.batches.map(batch => {
    const rows = doc.data.transactions.filter(item => item.batch_id === batch.id);
    const columns = columnsFor(batch.kind, rows);
    return (
      <div key={batch.id}>
        <dl>
          {batchSummary(batch).map(item => <div key={item.key}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}
        </dl>
        {rows.length > 0 && (
          <table>
            <thead><tr>{columns.map(col => <th key={col.key}>{col.label}</th>)}</tr></thead>
            <tbody>
              {rows.slice(0, 50).map((row, i) => (
                <tr key={row.id} style={{ animationDelay: Math.min(i, 8) * 70 + "ms" }}>
                  {columns.map(col => <td key={col.key}>{col.get(row)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows.length > 50 && <p>Showing the first 50 rows. See JSON for the full result.</p>}
      </div>
    );
  });
}

function Content({ doc, tab }: { doc: EngineDoc; tab: string }) {
  if (tab === "JSON") return <pre>{JSON.stringify(doc, null, 2)}</pre>;
  if (doc.status === "refused") {
    return (
      <>
        <p>{doc.error.message}</p>
        {doc.error.code === "AMBIGUOUS_DATE" && (
          <a href="#date-order" className="site-link">Choose day first or month first under Date order, then run again.</a>
        )}
        <p>No data was released.</p>
      </>
    );
  }
  if (tab === "Data") return <Data doc={doc} />;
  if (tab === "Checks") return (
    <dl>
      {doc.assertions.map(check => (
        <div key={check.id}>
          <dt>{check.rule}</dt>
          <dd>{check.expected} {check.passed ? "=" : "≠"} {check.computed}</dd>
        </div>
      ))}
    </dl>
  );
  const evidence = Object.entries(doc.evidence);
  return (
    <>
      <dl>{evidence.slice(0, 100).map(([field, source]) => (
        <div key={field}>
          <dt>{field} · {source.method}
            {source.page != null && " · page " + source.page}
            {source.row != null && " · row " + source.row}
          </dt>
          <dd>{source.raw_text}</dd>
        </div>
      ))}</dl>
      {evidence.length > 100 && <p>Showing the first 100 sources. See JSON for all evidence.</p>}
    </>
  );
}

export function DemoOutput({ doc }: { doc: EngineDoc }) {
  const [tab, setTab] = useState("Data");
  const refused = doc.status === "refused";
  const available = refused ? tabs.filter(item => item.id === "Data" || item.id === "JSON") : tabs;
  return (
    <div className={styles.output}>
      <div role="status" className={styles.stamp} data-refused={refused}>
        {refused ? "REFUSED · " + doc.error.code : "RELEASED"}
      </div>
      <TabList items={available} value={tab} onChange={setTab} label="Run output" idBase="demo" />
      {available.map(({ id }) => (
        <div key={id} role="tabpanel" id={tabIds("demo", id).panel} aria-labelledby={tabIds("demo", id).tab}
          tabIndex={0} hidden={tab !== id} className={styles.content}>
          {tab === id && <Content doc={doc} tab={tab} />}
        </div>
      ))}
    </div>
  );
}
