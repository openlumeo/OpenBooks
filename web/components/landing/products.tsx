"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Section } from "./section";
import styles from "./products.module.css";

type Line = { text: string; mark?: boolean; match?: number };

const products = [
  {
    id: "classify",
    name: "Classify",
    title: "Name the file before reading it",
    definition: "Classify reports the detected format, layout version and document kind. A layout it does not know is refused, not guessed.",
    steps: ["Detect the file format", "Match a known layout", "Report the kind, or return UNKNOWN_LAYOUT"],
    source: [
      { text: "Date, Item, Quantity, Status", mark: true, match: 0 },
      { text: "2026-04-02, Paper clips, 12, received" },
    ],
    output: [
      { text: '"detected_format": "csv",', mark: true, match: 0 },
      { text: '"kind": "tabular_data"' },
    ],
  },
  {
    id: "extract",
    name: "Extract",
    title: "Keep every value tied to its source",
    definition: "Extract returns document fields and rows with the page, row and raw text behind each value.",
    steps: ["Read the requested fields", "Attach page, row and raw text", "Check required values"],
    source: [
      { text: "Project: Cedar", mark: true, match: 0 },
      { text: "Items received: 12", mark: true, match: 1 },
    ],
    output: [
      { text: '"project": "Cedar",', mark: true, match: 0 },
      { text: '"items_received": { "value": 12, "page": 1, "row": 2 }', mark: true, match: 1 },
    ],
  },
  {
    id: "split",
    name: "Split",
    title: "Group rows into cited sections",
    definition: "Split groups parsed rows by the size you choose. Each section keeps its source references for search or retrieval.",
    steps: ["Take the parsed rows", "Choose rows per section", "Download the sections as JSON"],
    source: [
      { text: "row 2   Paper clips", mark: true, match: 0 },
      { text: "row 3   Notebooks", mark: true, match: 0 },
      { text: "row 4   Markers", mark: true, match: 1 },
    ],
    output: [
      { text: '{ "section": 1, "rows": [2, 3] },', mark: true, match: 0 },
      { text: '{ "section": 2, "rows": [4] }', mark: true, match: 1 },
    ],
  },
  {
    id: "parse",
    name: "Parse",
    title: "One schema for every supported file",
    definition: "Parse returns openbooks.v1 JSON with ISO dates and typed values, so supported layouts produce the same shape.",
    steps: ["Read with the layout's own parser", "Normalise dates and field types", "Release only when validation passes"],
    source: [
      { text: "05/04/2026  Item: Notebooks", mark: true, match: 0 },
      { text: "Quantity: 3" },
    ],
    output: [
      { text: '"date": "2026-04-05",', mark: true, match: 0 },
      { text: '"quantity": 3' },
    ],
  },
] satisfies { id: string; name: string; title: string; definition: string; steps: string[]; source: Line[]; output: Line[] }[];

function getProductFromHash() {
  if (typeof window === "undefined") return 0;
  const index = products.findIndex((product) => window.location.hash === `#op-${product.id}`);
  return index < 0 ? 0 : index;
}

export function Products() {
  const [activeIndex, setActiveIndex] = useState(0);
  const tabRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const active = products[activeIndex] ?? products[0]!;

  useEffect(() => {
    const syncFromHash = () => setActiveIndex(getProductFromHash());
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);

  const select = (index: number) => {
    const product = products[index];
    if (!product) return;
    setActiveIndex(index);
    if (window.location.hash !== `#op-${product.id}`) {
      window.history.pushState(null, "", `#op-${product.id}`);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLAnchorElement>, index: number) => {
    let nextIndex: number | undefined;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % products.length;
    if (event.key === "ArrowLeft") nextIndex = (index - 1 + products.length) % products.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = products.length - 1;
    if (nextIndex === undefined) return;
    event.preventDefault();
    tabRefs.current[nextIndex]?.focus();
    select(nextIndex);
  };

  return (
    <Section id="products" eyebrow="What Open Books does" heading="Four operations on one statement.">
      <nav className={styles.switcher} role="tablist" aria-label="Open Books operations">
        {products.map((product, index) => (
          <a
            key={product.id}
            ref={(node) => { tabRefs.current[index] = node; }}
            id={`tab-op-${product.id}`}
            href={`#op-${product.id}`}
            role="tab"
            aria-selected={activeIndex === index}
            aria-controls="product-panel"
            tabIndex={activeIndex === index ? 0 : -1}
            onClick={(event) => { event.preventDefault(); select(index); }}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {product.name}
          </a>
        ))}
      </nav>
      <article className={styles.row} role="tabpanel" id="product-panel" aria-labelledby={`tab-op-${active.id}`}>
        <div className={styles.copy}>
          <p className={styles.index}>0{activeIndex + 1} · {active.name}</p>
          <h3>{active.title}</h3>
          <p className={styles.definition}>{active.definition}</p>
          <ol className={styles.steps}>
            {active.steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
        </div>
        <figure className={styles.visual}>
          <div className={styles.comparison}>
            <Panel label="Source" lines={active.source} kind="source" />
            <span className={styles.connector} aria-hidden="true">→</span>
            <Panel label="Output" lines={active.output} kind="output" />
          </div>
          <figcaption>Illustrative sample · highlighted values stay linked</figcaption>
        </figure>
      </article>
    </Section>
  );
}

function Panel({ label, lines, kind }: { label: string; lines: Line[]; kind: "source" | "output" }) {
  return (
    <div className={`${styles.panel} ${styles[kind]}`}>
      <p className={styles.panelLabel}>{label}</p>
      <pre>
        {lines.map((line, i) => (
          <code key={line.text} data-mark={line.mark ? "true" : undefined} style={{ "--i": i, "--match": line.match ?? i } as React.CSSProperties}>{line.text}</code>
        ))}
      </pre>
    </div>
  );
}
