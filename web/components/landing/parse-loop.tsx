"use client";

import { useEffect, useRef, useState } from "react";
import { Braces, CircleCheck, RotateCcw } from "lucide-react";
import styles from "./parse-loop.module.css";

const fields = [
  { key: "input_value_1", label: "Input value 1", amount: 1200 },
  { key: "input_value_2", label: "Input value 2", amount: 6857 },
  { key: "input_value_3", label: "Input value 3", amount: 2757 },
  { key: "expected_result", label: "Expected result", amount: 5300 },
] as const;
const [opening, credit, debit, expected] = fields;
const calculated = opening.amount + credit.amount - debit.amount;
const matches = calculated === expected.amount;

export function ParseLoop() {
  const loop = useRef<HTMLElement>(null);
  const [started, setStarted] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [replay, setReplay] = useState(0);

  useEffect(() => {
    const element = loop.current;
    if (!element || started || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        setStarted(true);
        observer.disconnect();
      }
    }, { threshold: 0.15 });
    observer.observe(element);
    return () => observer.disconnect();
  }, [started]);

  return (
    <figure ref={loop} className={styles.loop} data-started={started} data-replay={replay % 2} aria-label="Sample statement and extracted JSON">
      <div className={styles.watermark} aria-hidden="true" />
      <div className={styles.stack}>
        <div className={styles.sheet}>
          <header>
            <span className={styles.logo} aria-hidden="true" />
            <strong>Sample document</strong>
            <span className={styles.barcode} aria-hidden="true" />
          </header>
          <div className={styles.meta}><span>Sample records</span><span>Page 1</span></div>
          <div className={styles.rows}>
            {fields.map(({ key, label, amount }, index) => (
              <button key={key} type="button" className={styles.row} data-active={selected === key} aria-pressed={selected === key} aria-label={`Highlight ${label}, ${amount}`} onFocus={() => setSelected(key)} onMouseEnter={() => setSelected(key)} onClick={() => setSelected(key)}>
                <span>{label}</span><strong>{amount}</strong><span className={styles.sourceBox} aria-hidden="true" />
                <span className={styles.rowIndex} aria-hidden="true">{index + 1}</span>
              </button>
            ))}
            <span className={styles.beam} aria-hidden="true" />
          </div>
          <div className={styles.stub} aria-hidden="true" />
        </div>
      </div>
      <svg className={styles.connectors} viewBox="0 0 540 504" preserveAspectRatio="none" aria-hidden="true">
        {fields.map(({ key }, index) => <path key={key} data-active={selected === key} d={`M365 ${122 + index * 40} C430 ${122 + index * 40} 350 ${341 + index * 21} 278 ${341 + index * 21}`} />)}
      </svg>
      <div className={styles.code}>
        <header><Braces size={16} aria-hidden="true" /> JSON preview <span>Page 1</span></header>
        <div className={styles.values}>
          <span aria-hidden="true">&#123;</span>
          {fields.map(({ key, amount }, i) => (
            <div key={key} className={styles.line} data-active={selected === key}>
              <span className={styles.jsonPair}>&quot;{key}&quot;: <strong>{amount}</strong>{i < fields.length - 1 ? "," : ""}</span><small>number</small>
            </div>
          ))}
          <span aria-hidden="true">&#125;</span>
        </div>
        <div className={styles.proof}>
          {matches ? <><CircleCheck size={15} aria-hidden="true" /> Types valid · Arithmetic checked</> : "Balance mismatch"}
        </div>
        <div className={styles.controls}>
          <button type="button" onClick={() => setReplay((value) => value + 1)}><RotateCcw size={13} aria-hidden="true" /> Replay</button>
          {selected && <button type="button" onClick={() => setSelected(null)}>Clear highlight</button>}
        </div>
      </div>
      <figcaption className={styles.instructions}>Select a source row to trace it to its JSON field.</figcaption>
    </figure>
  );
}
