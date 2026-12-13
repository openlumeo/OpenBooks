"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowRight, FileText } from "lucide-react";
import { Section } from "./section";
import styles from "./products.module.css";

const products = [
  {
    id: "classify",
    name: "Classify",
    title: "Find the right reader for each file.",
    definition: "A statement and a trial balance can both arrive as spreadsheets. Open Books checks the headers and layout to identify what each file contains.",
    hint: "Select a file to see which columns identify it.",
    Demo: Classify,
  },
  {
    id: "extract",
    name: "Extract",
    title: "See where a figure came from.",
    definition: "Keep each value beside the row and page it came from. When a reviewer asks about a number, the original line is already in reach.",
    hint: "Choose an entry to reveal its source reference.",
    Demo: Extract,
  },
  {
    id: "split",
    name: "Split",
    title: "Break up a long statement without losing your place.",
    definition: "Group rows for search or review. Each section carries its original row references, even when the group size changes.",
    hint: "Change the number of rows in each section.",
    Demo: Split,
  },
  {
    id: "edit",
    name: "Edit",
    title: "Check a correction before you commit it.",
    definition: "One misplaced digit changes the closing balance. Try correcting a draft against the printed total and watch the difference update.",
    hint: "This example runs in your browser. The source file stays unchanged.",
    Demo: Edit,
  },
  {
    id: "parse",
    name: "Parse",
    title: "Give different layouts the same structure.",
    definition: "Turn dates, descriptions and signed values into consistent fields across supported formats. Your importer can use the same columns each time.",
    hint: "Switch between the printed rows and their parsed values.",
    Demo: Parse,
  },
];

const rows = [
  { day: "04", label: "Supplies", value: -120 },
  { day: "06", label: "Deposit", value: 650 },
  { day: "08", label: "Travel", value: -180 },
  { day: "12", label: "Services", value: 340 },
  { day: "16", label: "Delivery", value: -90 },
  { day: "18", label: "Refund", value: 50 },
];

const files = [
  { file: "April.csv", kind: "Bank statement", columns: ["Date", "Debit", "Credit", "Balance"] },
  { file: "Ledger.xlsx", kind: "Trial balance", columns: ["Account", "Opening", "Debit", "Credit"] },
];

function Classify() {
  const [selected, setSelected] = useState(0);
  const file = files[selected]!;
  return (
    <>
      <div className={styles.options} role="group" aria-label="Choose a file">
        {files.map(({ file }, i) => (
          <button key={file} aria-pressed={selected === i} onClick={() => setSelected(i)}>
            <FileText size={18} aria-hidden="true" />{file}
          </button>
        ))}
      </div>
      <div className={styles.columns} key={file.file}>
        {file.columns.map(column => <span key={column}>{column}</span>)}
      </div>
      <div className={styles.result} aria-live="polite">
        <span>Detected layout</span><strong>{file.kind}</strong>
      </div>
    </>
  );
}

function Extract() {
  const [selected, setSelected] = useState(2);
  return (
    <>
      <div className={styles.entries} role="group" aria-label="Statement entries">
        {rows.slice(0, 3).map(({ day, label, value }, i) => (
          <button key={day} aria-pressed={selected === i} onClick={() => setSelected(i)}>
            <span>{day} Apr</span><span>{label}</span><strong>{value}</strong>
          </button>
        ))}
      </div>
      <div className={styles.result} aria-live="polite">
        <span>Page 1 · Row {selected + 1}</span><strong>{rows[selected]!.label} · {rows[selected]!.value}</strong>
      </div>
    </>
  );
}

function Split() {
  const [size, setSize] = useState(2);
  return (
    <>
      <div className={styles.options} role="group" aria-label="Rows per section">
        {[2, 3].map(count => <button key={count} aria-pressed={count === size} onClick={() => setSize(count)}>{count} rows</button>)}
      </div>
      <div className={styles.sections} aria-live="polite">
        {Array.from({ length: rows.length / size }, (_, i) => (
          <div key={size + "-" + i}>
            <strong>Rows {i * size + 1}–{(i + 1) * size}</strong>
            <span>{rows.slice(i * size, (i + 1) * size).map(row => row.label).join(", ")}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function Edit() {
  const [draft, setDraft] = useState("210");
  const valid = /^\d{1,6}$/.test(draft);
  const closing = 1200 - Number(draft);
  return (
    <>
      <div className={styles.balance}><span>Opening balance</span><strong>1,200</strong></div>
      <label className={styles.balance}>Draft debit
        <input inputMode="numeric" value={draft} maxLength={6} aria-invalid={!valid} onChange={e => setDraft(e.target.value)} />
      </label>
      <div className={styles.balance}><span>Printed closing balance</span><strong>1,080</strong></div>
      <div className={styles.result} aria-live="polite">
        {valid ? <><span>Calculated {closing.toLocaleString("en-US")}</span><strong>{closing === 1080 ? "Balances match" : "Difference " + (closing - 1080).toLocaleString("en-US")}</strong></> : "Enter up to six digits."}
      </div>
      <button className={styles.reset} onClick={() => setDraft(draft === "120" ? "210" : "120")}>{draft === "120" ? "Reset example" : "Try 120"}</button>
    </>
  );
}

function Parse() {
  const [parsed, setParsed] = useState(true);
  return (
    <>
      <div className={styles.options} role="group" aria-label="Row format">
        <button aria-pressed={!parsed} onClick={() => setParsed(false)}>Original</button>
        <ArrowRight aria-hidden="true" size={18} />
        <button aria-pressed={parsed} onClick={() => setParsed(true)}>Parsed</button>
      </div>
      <table className={styles.table}>
        <thead><tr><th>Date</th><th>Entry</th><th>Value</th></tr></thead>
        <tbody key={String(parsed)}>{rows.slice(0, 3).map(({ day, label, value }) => (
          <tr key={day}><td>{parsed ? "2026-04-" + day : day + " Apr 26"}</td><td>{label}</td><td>{parsed ? value : Math.abs(value) + (value < 0 ? " DR" : " CR")}</td></tr>
        ))}</tbody>
      </table>
    </>
  );
}

export function Products() {
  const [activeIndex, setActiveIndex] = useState(0);
  const tabRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const active = products[activeIndex]!;

  useEffect(() => {
    function syncFromHash() {
      const index = products.findIndex(({ id }) => window.location.hash === "#op-" + id);
      if (index < 0) return;
      setActiveIndex(index);
      document.getElementById("products")?.scrollIntoView({ block: "start" });
    }
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);

  function select(index: number) {
    setActiveIndex(index);
    const hash = "#op-" + products[index]!.id;
    if (window.location.hash !== hash) window.history.pushState(null, "", hash);
  }

  function onKeyDown(event: KeyboardEvent<HTMLAnchorElement>, index: number) {
    const destinations: Record<string, number> = {
      ArrowRight: (index + 1) % products.length,
      ArrowLeft: (index - 1 + products.length) % products.length,
      Home: 0,
      End: products.length - 1,
    };
    const next = destinations[event.key];
    if (next === undefined) return;
    event.preventDefault();
    tabRefs.current[next]?.focus();
    select(next);
  }

  return (
    <Section id="products" eyebrow="Explore Open Books" heading="From a file to figures you can check.">
      <nav className={styles.switcher} role="tablist" aria-label="Open Books operations">
        {products.map((product, index) => (
          <a key={product.id} ref={node => { tabRefs.current[index] = node; }}
            id={"tab-op-" + product.id} href={"#op-" + product.id} role="tab"
            aria-selected={activeIndex === index} aria-controls="product-panel"
            tabIndex={activeIndex === index ? 0 : -1}
            onClick={event => { event.preventDefault(); select(index); }}
            onKeyDown={event => onKeyDown(event, index)}>
            {product.name}
          </a>
        ))}
      </nav>
      <article className={styles.row} id="product-panel" role="tabpanel" aria-labelledby={"tab-op-" + active.id}>
        <div className={styles.copy}>
          <h3>{active.title}</h3>
          <p>{active.definition}</p>
          <p className={styles.hint}>{active.hint}</p>
        </div>
        <div className={styles.paper} key={active.id}>
          <div className={styles.header}><span>April 2026</span><span>{active.name} example</span></div>
          <active.Demo />
        </div>
      </article>
    </Section>
  );
}
