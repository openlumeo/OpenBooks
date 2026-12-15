"use client";

import { useState } from "react";
import { Section } from "./section";
import styles from "./ocr-showcase.module.css";

const scripts = [
  { label: "Spanish", lang: "es", text: "Saldo final" },
  { label: "Japanese", lang: "ja", text: "期末残高" },
  { label: "Arabic", lang: "ar", text: "الرصيد الختامي" },
  { label: "Hindi", lang: "hi", text: "अंतिम शेष" },
];

const parsers = ["LiteParse + OCRia-nano-1", "Indra 1.1.2", "Marker (fast)", "LiteParse + Tesseract"];
const scores = [
  ["ParseBench-2", "59.2", "55.1", "52.5", "48.7"],
  ["OmniParseBench", "74.8", "70.9", "69.8", "42.3"],
  ["ParseBench-1", "52.7", "42.6", "40.4", "40.5"],
  ["olmOCR-bench", "60.9", "60.8", "60.8", "45.7"],
  ["BHL error rate (lower is better)", "0.048", "0.062", "0.067", "0.275"],
  ["Pages/s on 16 vCPUs", "27.8", "29.6", "24.7", "14.2"],
] as const;

function Benchmarks() {
  const [metric, setMetric] = useState(0);
  const [name, ...values] = scores[metric]!;
  const lower = name.startsWith("BHL");
  const throughput = name.startsWith("Pages");
  const maximum = lower || throughput ? Math.max(...values.map(Number)) : 100;
  const best = (lower ? Math.min : Math.max)(...values.map(Number));

  return (
    <section className={styles.results} aria-labelledby="ocr-results-title">
      <div className={styles.intro}>
        <h3 id="ocr-results-title">How the parsers compare</h3>
        <p>CPU results reported in the <a href="https://arxiv.org/html/2611.38018v1#S2.T3">OCRia-nano-1 paper</a>.</p>
        <label>
          Benchmark
          <select value={metric} onChange={event => setMetric(Number(event.target.value))}>
            {scores.map(([label], index) => <option key={label} value={index}>{label}</option>)}
          </select>
        </label>
      </div>
      <div className={styles.chart} aria-live="polite" aria-atomic="true">
        <p>{lower ? "Error rate · Lower is better" : throughput ? "Pages per second · Higher is better" : "Score out of 100 · Higher is better"}</p>
        <ul>
          {values.map((value, index) => (
            <li key={parsers[index]} data-best={Number(value) === best}>
              <span>{parsers[index]}</span>
              <strong>{value}</strong>
              <div aria-hidden="true" className={styles.track}><span style={{ width: (Number(value) / maximum) * 100 + "%" }} /></div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function OcrShowcase() {
  const [index, setIndex] = useState(0);
  const sample = scripts[index]!;
  return (
    <Section id="ocr" heading="Read numbers from scanned statements.">
      <div className={styles.stage}>
        <div className={styles.copy}>
          <h3 className="t-card-title">Keep every number in its column.</h3>
          <p>Open Books reads embedded text first. On a scan, OCR locates each line so the parser can pair a number with the right label. Only supported layouts can pass verification.</p>
          <div className={styles.choices} role="group" aria-label="Example language">
            {scripts.map((script, i) => (
              <button key={script.lang} aria-pressed={i === index} onClick={() => setIndex(i)}>{script.label}</button>
            ))}
          </div>
          <p>These examples illustrate text recognition. Layout support varies by document.</p>
        </div>
        <div className={styles.demo} aria-live="polite">
          <div className={styles.document} key={sample.lang}>
            <span>Scanned line</span>
            <div className={styles.field}><bdi lang={sample.lang}>{sample.text}</bdi><strong>5,100</strong></div>
            <span>Parsed field</span>
            <code>closing_balance = 5100</code>
          </div>
        </div>
      </div>
      <Benchmarks />
    </Section>
  );
}
