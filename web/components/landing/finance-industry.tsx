"use client";

import { useEffect, useRef } from "react";
import { Section } from "./section";
import { FinanceIllustration, type IllustrationKind } from "./finance-illustration";
import styles from "./finance-industry.module.css";

const tools = [
  { title: "Financial tables", illustration: "table", href: "#op-parse", body: "Extract transaction rows and compare their sum with the balance printed on the statement.", detail: "statement rows to checked total" },
  { title: "Source citations", illustration: "citation", href: "#op-extract", body: "Follow a value back to the page, row and raw text that support it.", detail: "value to source page and row" },
  { title: "OCR for scans", illustration: "scan", href: "#ocr", body: "Read text from scanned statements and recover the position of each amount.", detail: "scan → text → coordinates" },
  { title: "Sections for retrieval", illustration: "groups", href: "#playground", body: "Split parsed rows into JSON sections with source references for a search index or RAG pipeline.", detail: "rows to cited sections" },
  { title: "One financial schema", illustration: "schema", href: "/docs/supported-formats-and-limits", body: "Bring supported bank exports, tax forms and settlement reports into openbooks.v1.", detail: "CSV + PDF + XLSX → JSON" },
  { title: "Multilingual recognition", illustration: "scripts", href: "#ocr", body: "Route different scripts through OCR before checking the document layout.", detail: "Saldo · solde · saldo" },
];

const problems = [
  ["Scanned bank statements", "Amounts sit in columns that OCR can shift. A debit read as a credit changes the balance you post."],
  ["Long multi-page PDFs", "Rows break across pages. A repeated or dropped line is easy to miss when you check by eye."],
  ["Exports from different banks", "Each layout names and orders its columns differently. Copying them into one sheet mixes dates and signs."],
  ["Figures you must defend", "A reviewer asks where a number came from. Without a page and row, the answer means searching the file again."],
];

export function FinanceIndustry() {
  const cards = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = cards.current;
    if (!host || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let animation: { cancel: () => void } | undefined;
    let disposed = false;
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry?.isIntersecting || animation || disposed) return;
      const { animate } = await import("animejs");
      if (disposed) return;
      animation = animate(host.querySelectorAll("[data-finance-card]"), { opacity: [0, 1], translateY: [12, 0], delay: (_el: unknown, i = 0) => i * 75, duration: 480, ease: "out(3)" });
    }, { threshold: .15 });
    observer.observe(host);
    return () => { disposed = true; observer.disconnect(); animation?.cancel(); };
  }, []);
  return (
    <Section id="finance" heading="Problems we solve for finance teams." className={styles.section}>
      <div className={styles.manifesto}>
        <p className="t-lede">A value in the wrong column can change the result while remaining easy to miss. Open Books traces extracted values to their source, and arithmetic checks can catch inconsistencies before posting.</p>
        <div className={styles.problems}>
          {problems.map(([title, body], i) => <article className={styles.problem} key={title}><span className={styles.number} aria-hidden="true">{i + 1}</span><h3>{title}</h3><p>{body}</p></article>)}
        </div>
        <figure className={styles.check}>
          <table>
            <caption>Example: column check</caption>
            <thead><tr><th scope="col">Row</th><th scope="col">Description</th><th scope="col">Debit</th><th scope="col">Credit</th></tr></thead>
            <tbody>
              <tr><th scope="row">Source</th><td>Travel</td><td>120</td><td /></tr>
              <tr><th scope="row">Extracted</th><td>Travel</td><td /><td className={styles.wrong}>120</td></tr>
            </tbody>
          </table>
          <div className={styles.comparison} aria-label="Debit to credit column mismatch">
            <span>Source row</span><strong>Debit <b>120</b></strong><i aria-hidden="true">→</i><span>Extracted row</span><strong className={styles.mismatch}>Credit <b>120</b></strong>
          </div>
          <figcaption><strong>120 moved from debit to credit.</strong> Trace the extracted value to its cited source row.</figcaption>
        </figure>
      </div>
      <div className={styles.approach}>
        <div className={styles.approachIntro}>
          <h3>Your financial document workflow</h3>
          <p>Turn statements and reports into structured rows you can trace, compare, and review.</p>
        </div>
        <div className={styles.grid} ref={cards}>
          {tools.map(({ title, href, illustration, body }) => (
            <a key={title} href={href} className={styles.tile} data-finance-card>
              <div className={styles.visual} aria-hidden="true"><FinanceIllustration kind={illustration as IllustrationKind} className={styles.diagram} /></div>
              <h3 className="t-card-title">{title} <span aria-hidden="true">↗</span></h3>
              <p className="t-body-sm">{body}</p>
            </a>
          ))}
        </div>
      </div>
    </Section>
  );
}
