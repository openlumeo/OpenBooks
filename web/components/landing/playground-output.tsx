import { Groups, ParsedRows, ExampleRows } from "./playground-records";
import Link from "next/link";
import { isReleased, type EngineDoc, type ReleasedDoc, type RolesDoc } from "@/lib/types";
import { STAGES, STAGE_LABEL, classifyRows, extractRows, modelRows, tokenRows, transactionRows, type PlaygroundTab, type RunState } from "./playground-data";
import styles from "./playground.module.css";

type Pair = { label: string; value: string; tone?: "released" | "refused" };

function StatusHead({ value, tone }: { value: string; tone: "released" | "refused" }) {
  return (
    <div className={styles.head}>
      <span className="t-mono">Status</span>
      <span className={styles.status} data-tone={tone}>
        {value}
      </span>
    </div>
  );
}

function Pairs({ rows }: { rows: readonly Pair[] }) {
  return (
    <dl className={styles.rows}>
      {rows.map((r) => (
        <div key={r.label} className={styles.row}>
          <dt className="t-mono">{r.label}</dt>
          <dd data-tone={r.tone}>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Details({ value }: { value: unknown }) {
  return (
    <>
      <details className={styles.json}>
        <summary>View JSON</summary>
        <pre>{JSON.stringify(value, null, 2)}</pre>
      </details>
      <Link href="/app" className="lp-link">
        Open the full workspace
      </Link>
    </>
  );
}

function RefusedView({ doc }: { doc: Extract<EngineDoc, { status: "refused" }> }) {
  return (
    <>
      <StatusHead value="Refused" tone="refused" />
      <Pairs rows={[{ label: "Reason", value: `${doc.error.code}: ${doc.error.message}` }]} />
      <Details value={doc} />
    </>
  );
}

function ClassifyView({ doc }: { doc: ReleasedDoc }) {
  return (
    <>
      <StatusHead value="Released" tone="released" />
      <Pairs rows={classifyRows(doc)} />
      <Details value={doc} />
    </>
  );
}

function ExtractView({ doc }: { doc: ReleasedDoc }) {
  return (
    <>
      <StatusHead value="Released" tone="released" />
      <Pairs rows={extractRows(doc)} />
      <h3 className={`t-mono ${styles.proof}`}>Proof</h3>
      {doc.data.batches[0]?.kind === "form_1099b" ? (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead><tr><th>Sale</th><th>Proceeds</th><th>Cost basis</th><th>Gain/loss</th></tr></thead>
            <tbody>{doc.data.transactions.slice(0, 10).map((t) => (
              <tr key={t.id}>
                <td>{t.description}</td>
                {["proceeds", "cost_basis", "gain_loss"].map((field) => {
                  const source = doc.evidence[t.id + "." + field];
                  return <td key={field}>{source?.raw_text ?? "-"} {source?.row != null && <small>Row {source.row}</small>}</td>;
                })}
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Date</th>
            <th>Description</th>
            <th>Amount</th>
            <th>Source</th>
          </tr>
        </thead>
        <tbody>
          {transactionRows(doc).map((t) => (
            <tr key={t.id}>
              <td>{t.date}</td>
              <td>{t.description}</td>
              <td>{t.amount}</td>
              <td>
                <span className={styles.tag}>{t.source}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      )}
      <ul className={styles.checks}>
        {doc.assertions.map((a) => (
          <li key={a.id} data-pass={a.passed}>
            {a.rule}: {a.expected} / {a.computed}
          </li>
        ))}
      </ul>
      <p className="t-body-sm">Each check compares a figure stated in the file with the same figure computed from its rows.</p>
      <Details value={doc} />
    </>
  );
}

function DocView({ tab, doc }: { tab: PlaygroundTab; doc: EngineDoc }) {
  if (!isReleased(doc)) return <RefusedView doc={doc} />;
  if (tab === "model") {
    return (
      <>
        <p className="t-body-sm">Run a PDF or scan to see the model reading.</p>
        <Details value={doc} />
      </>
    );
  }
  if (tab === "parse") return <><ParsedRows doc={doc} /><Details value={doc} /></>;
  if (tab === "split") return (
    <Groups records={doc.data.transactions.map((data) => ({
      source: [doc.file.name, data.batch_id, data.id].join(" / "),
      data,
    }))} />
  );
  if (tab === "classify") return <ClassifyView doc={doc} />;
  return <ExtractView doc={doc} />;
}

function RolesView({ doc }: { doc: RolesDoc }) {
  return (
    <>
      <Pairs rows={modelRows(doc)} />
      <ul className={styles.tokens}>
        {tokenRows(doc).map((t, i) => (
          <li key={`${i}-${t.text}`} data-abstained={t.abstained}>
            <span>{t.text}</span>
            <span className="t-mono">{t.abstained ? "abstained" : t.role}</span>
          </li>
        ))}
      </ul>
      <p className="t-body-sm">The model checks which column each word belongs to. It abstains when unsure, and a file is still released only by its arithmetic.</p>
      <Details value={doc} />
    </>
  );
}

export function PlaygroundOutput({ tab, state }: { tab: PlaygroundTab; state: RunState }) {
  if (state.kind === "preview") return <ExampleRows preview={state.preview} tab={tab} />;
  if (state.kind === "idle") {
    return <p className="t-body-sm">Choose a sample and select Test a file to see the engine output here.</p>;
  }
  if (state.kind === "error") {
    return (
      <p className={styles.error} role="alert">
        {state.message}
      </p>
    );
  }
  if (state.kind === "running") {
    return (
      <>
        <p role="status">{state.stages.length ? "Checking " : "Loading "}{state.name}…</p>
        {tab === "model" ? <p>Reading column roles...</p> : <ol className={styles.stages}>
          {STAGES.map((s) => (
            <li key={s} data-done={state.stages.includes(s)}>
              {STAGE_LABEL[s]}
            </li>
          ))}
        </ol>}
        <span className={styles.scan} aria-hidden="true" />
      </>
    );
  }
  if (state.kind === "roles") return <RolesView doc={state.doc} />;
  return <DocView tab={tab} doc={state.doc} />;
}
