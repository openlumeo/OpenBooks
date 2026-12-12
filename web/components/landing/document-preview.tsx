"use client";

import { useEffect, useState } from "react";
import styles from "./document-preview.module.css";

const steps = [
  { title: "Send the file", detail: "Drop in a statement. The original stays yours; Lumeo starts with the pages you send." },
  { title: "Read the page", detail: "Text and table structure are recovered, with each value kept in context." },
  { title: "Check the balance", detail: "Opening balance, activity, and closing balance are checked against one another." },
  { title: "Export clean data", detail: "Download a structured JSON result with source details ready to review." },
];

const pages = [
  { kind: "STATEMENT · 01", name: "Northstar Business", date: "01—31 OCT 2025", balance: "$18,420.16" },
  { kind: "ACTIVITY · 02", name: "Account activity", date: "OCTOBER 2025", balance: "$18,420.16" },
  { kind: "RESULT · 03", name: "Reconciliation", date: "CHECK COMPLETE", balance: "$18,420.16" },
];

export function DocumentPreview() {
  const [step, setStep] = useState(0);
  const [manual, setManual] = useState(false);

  useEffect(() => {
    if (manual) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const timer = window.setInterval(() => {
      if (!reduced.matches && !document.hidden) setStep((current) => (current + 1) % steps.length);
    }, 3800);
    return () => window.clearInterval(timer);
  }, [manual]);

  const activePage = Math.min(2, step);
  const page = pages[activePage]!;

  return (
    <section className={styles.preview} aria-label="How Lumeo reads a financial document">
      <div className={styles.stage}>
        <div className={styles.carousel} aria-hidden="true">
          {pages.map((item, index) => (
            <article className={`${styles.page} ${index === activePage ? styles.center : index === (activePage + 1) % pages.length ? styles.right : styles.left}`} key={item.kind}>
              <header className={styles.paperHead}><span>{item.kind}</span><span>lumeo</span></header>
              <div className={styles.brandRow}><span className={styles.bankIcon}>N</span><div><b>{item.name}</b><small>BUSINESS CHECKING · •• 0842</small></div></div>
              <div className={styles.rule} />
              <div className={styles.summary}><span>ENDING BALANCE</span><b>{item.balance}</b><small>{item.date}</small></div>
              <div className={styles.tableHead}><span>DATE</span><span>DESCRIPTION</span><span>AMOUNT</span></div>
              {[ ["10/31", "Closing balance", "$18,420.16"], ["10/29", "ACH · Cedar Studio", "− 2,850.00"], ["10/26", "Client payment", "+ 6,200.00"], ["10/21", "Cloud services", "− 184.50"], ["10/18", "Wire · Fieldwork Co.", "+ 4,100.00"], ["10/12", "Office supplies", "− 328.90"] ].map((row, i) => (
                <div className={`${styles.row} ${index === activePage && i === 0 ? styles.ocrRow : ""}`} key={row.join("-")}>
                  {row.map((cell, cellIndex) => <span key={cellIndex}>{cell}</span>)}
                </div>
              ))}
              {index === activePage && <div key={step} className={styles.scanBeam} />}
              {index === 0 && <div className={styles.lumeoTag}><i /> LUMEO READ</div>}
              <footer className={styles.paperFoot}><span>Member FDIC</span><span>PAGE 01 / 04</span></footer>
            </article>
          ))}
        </div>
        <div className={styles.readStatus} aria-live="polite"><i /> {step < 2 ? "Reading statement" : step === 2 ? "Balance verified" : "JSON ready"}<span>{step + 1} / 4</span></div>
      </div>
      <div className={styles.story}>
        <div className={styles.steps} role="group" aria-label="Document processing steps">
          {steps.map((item, index) => (
            <button key={item.title} type="button" className={index === step ? styles.active : ""} aria-pressed={index === step} onClick={() => { setManual(true); setStep(index); }}>
              <span className={styles.stepNumber}>0{index + 1}</span><span className={styles.stepTitle}>{item.title}</span>
            </button>
          ))}
        </div>
        <p className={styles.description} aria-live="polite">{steps[step]!.detail}</p>
      </div>
      <span className={styles.srOnly}>{page.kind}: {page.name}</span>
    </section>
  );
}
