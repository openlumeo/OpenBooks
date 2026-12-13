"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import styles from "./document-preview.module.css";

const steps = [
  { title: "Choose a file", detail: "Upload a statement to start. The original file stays yours." },
  { title: "Read the statement", detail: "Dates, descriptions, amounts and their page or row references are recovered." },
  { title: "Check the result", detail: "Compare the calculated result with the printed result. A match checks the arithmetic, not whether each entry is correct." },
  { title: "Review the result", detail: "Inspect the structured data and source references before exporting." },
];

const pages = [
  { kind: "DOCUMENT · 01", name: "Sample document", date: "RECORDS 01—31", balance: "18,420" },
  { kind: "ROWS · 02", name: "Extracted records", date: "SAMPLE ROWS", balance: "18,420" },
  { kind: "RESULT · 03", name: "Checked output", date: "CHECK COMPLETE", balance: "18,420" },
];

export function DocumentPreview() {
  const [step, setStep] = useState(0);
  const preview = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(true);
  const [replay, setReplay] = useState(0);
  const playing = visible && !paused;

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => setPaused(motion.matches);
    syncMotion();
    motion.addEventListener("change", syncMotion);
    const observer = new IntersectionObserver(([entry]) => setVisible(!!entry?.isIntersecting));
    if (preview.current) observer.observe(preview.current);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", syncMotion);
    };
  }, []);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setStep(current => (current + 1) % steps.length);
    }, 3800);
    return () => window.clearInterval(timer);
  }, [playing, replay]);

  const activePage = Math.min(2, step);
  const page = pages[activePage]!;

  return (
    <section ref={preview} className={styles.preview} aria-label="How Lumeo reads a document">
      <div className={styles.stage}>
        <div className={styles.carousel} aria-hidden="true">
          {pages.map((item, index) => (
            <article className={`${styles.page} ${index === activePage ? styles.center : index === (activePage + 1) % pages.length ? styles.right : styles.left}`} key={item.kind}>
              <header className={styles.paperHead}><span>{item.kind}</span><span>lumeo</span></header>
              <div className={styles.brandRow}><span className={styles.bankIcon}>N</span><div><b>{item.name}</b><small>DOCUMENT · SAMPLE 0842</small></div></div>
              <div className={styles.rule} />
              <div className={styles.summary}><span>FINAL VALUE</span><b>{item.balance}</b><small>{item.date}</small></div>
              <div className={styles.tableHead}><span>DATE</span><span>DESCRIPTION</span><span>VALUE</span></div>
              {[ ["10/31", "Final value", "18,420"], ["10/29", "Record A", "2,850"], ["10/26", "Record B", "6,200"], ["10/21", "Record C", "184"], ["10/18", "Record D", "4,100"], ["10/12", "Record E", "328"] ].map((row, i) => (
                <div className={`${styles.row} ${index === activePage && i === 0 ? styles.ocrRow : ""}`} key={row.join("-")}>
                  {row.map((cell, cellIndex) => <span key={cellIndex}>{cell}</span>)}
                </div>
              ))}
              {index === activePage && <div key={`${step}-${replay}`} className={styles.scanBeam} style={{ animationPlayState: playing ? "running" : "paused" }} />}
              {index === 0 && <div className={styles.lumeoTag}><i /> LUMEO READ</div>}
              <footer className={styles.paperFoot}><span>Member FDIC</span><span>PAGE 01 / 04</span></footer>
            </article>
          ))}
        </div>
        <div className={styles.readStatus}>
          <button type="button" aria-label={paused ? "Play walkthrough" : "Pause walkthrough"} onClick={() => setPaused(value => !value)}>
            {paused ? <Play size={16} /> : <Pause size={16} />}
          </button>
          {step < 2 ? "Reading statement" : step === 2 ? "Balance verified" : "JSON ready"}
          <span>{step + 1} / 4</span>
          <button type="button" aria-label="Replay walkthrough" onClick={() => { setStep(0); setReplay(value => value + 1); setPaused(false); }}>
            <RotateCcw size={16} />
          </button>
        </div>
      </div>
      <div className={styles.story}>
        <div className={styles.steps} role="group" aria-label="Document processing steps">
          {steps.map((item, index) => (
            <button key={item.title} type="button" className={index === step ? styles.active : ""} aria-pressed={index === step} onClick={() => { setStep(index); setPaused(true); }}>
              <span className={styles.stepNumber}>0{index + 1}</span><span className={styles.stepTitle}>{item.title}</span>
            </button>
          ))}
        </div>
        <p className={styles.description} aria-live={paused ? "polite" : "off"}>{steps[step]!.detail}</p>
      </div>
      <span className={styles.srOnly}>{page.kind}: {page.name}</span>
    </section>
  );
}
