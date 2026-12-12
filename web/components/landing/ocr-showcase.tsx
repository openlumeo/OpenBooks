"use client";

import { useEffect, useState } from "react";
import { Section } from "./section";
import styles from "./ocr-showcase.module.css";
import inboxStyles from "./inbox.module.css";

const scripts = [
  { label: "Latin", lang: "es", text: "Saldo final" },
  { label: "CJK", lang: "ja", text: "期末残高" },
  { label: "Right to left", lang: "ar", text: "الرصيد الختامي" },
  { label: "World", lang: "hi", text: "अंतिम शेष" },
];

// OCRia-nano-1 paper, tables 3 and 4. CPU configurations only.
const parsers = ["LiteParse + OCRia-nano-1", "Indra 1.1.2", "Marker (fast)", "LiteParse + Tesseract"];
const scores = [
  ["ParseBench-2", "59.2", "55.1", "52.5", "48.7"],
  ["OmniParseBench", "74.8", "70.9", "69.8", "42.3"],
  ["ParseBench-1", "52.7", "42.6", "40.4", "40.5"],
  ["olmOCR-bench", "60.9", "60.8", "60.8", "45.7"],
  ["BHL error rate (lower is better)", "0.048", "0.062", "0.067", "0.275"],
  ["Pages/s on 16 vCPUs", "27.8", "29.6", "24.7", "14.2"],
] as const;

const resultTabs = ["Overview", "Radar", ...scores.map(([name]) => name)] as const;
const radarRows = scores.slice(0, 4);
const parserColors = ["var(--accent)", "#a481dc", "#df914b", "#559bd9"];

function RadarComparison() {
  const [selected, setSelected] = useState(0);
  const order = parsers.map((_, i) => i).filter(i => i !== selected).concat(selected);
  return (
    <div className={styles.radarWrap}>
      <div className={styles.plot}>
        <svg viewBox="-120 -120 240 240" role="img" aria-label={`Benchmark comparison. Highlighted parser: ${parsers[selected]}`}>
          {[25, 50, 75, 100].map(r => (
            <polygon key={r} points={`0,-${r} ${r},0 0,${r} -${r},0`} fill="none" stroke="currentColor" opacity=".22" />
          ))}
          <path d="M-100 0H100 M0-100V100" stroke="currentColor" opacity=".25" strokeDasharray="2 3" />
          {order.map(i => {
            const active = i === selected;
            const vertices = radarRows.map((row, axis) => {
              const radius = Number(row[i + 1]);
              const angle = (axis - 1) * Math.PI / 2;
              return [Math.cos(angle) * radius, Math.sin(angle) * radius];
            });
            return (
              <g key={i} color={parserColors[i]} opacity={active ? 1 : .65}>
                <polygon points={vertices.map(point => point.join(",")).join(" ")}
                  fill="currentColor" fillOpacity={active ? .15 : 0} stroke="currentColor"
                  strokeWidth={active ? 2 : 1} strokeDasharray={active ? undefined : "3 2"} />
                {active && vertices.map(([x,y], axis) => (
                  <circle key={axis} cx={x} cy={y} r="3" fill="currentColor" stroke="var(--bg)" />
                ))}
              </g>
            );
          })}
        </svg>
        {radarRows.map((row, i) => (
          <div className={styles.axis} key={row[0]} data-axis={i}>
            {row[0]}<strong style={{color: parserColors[selected]}}>{row[selected + 1]}</strong>
          </div>
        ))}
      </div>
      <div className={styles.legend} role="group" aria-label="Highlight a parser">
        <strong>Compare parsers</strong>
        <span>Choose a parser to see its scores.</span>
        {parsers.map((name, i) => (
          <button key={name} type="button" aria-pressed={selected === i} onClick={() => setSelected(i)}>
            <i style={{background: parserColors[i]}} />{name}
          </button>
        ))}
        <small>0–100 · Higher is better · 25 points per ring</small>
      </div>
    </div>
  );
}
function bestIndex(values: readonly string[], lower: boolean) {
  return values.reduce((best, value, i) => (lower ? Number(value) < Number(values[best]) : Number(value) > Number(values[best])) ? i : best, 0);
}

export function OcrShowcase() {
  const [index, setIndex] = useState(0);
  const [manual, setManual] = useState(false);
  const [resultTab, setResultTab] = useState<string>("Overview");
  useEffect(() => {
    if (manual) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const timer = window.setInterval(() => {
      if (!motion.matches && !document.hidden) setIndex((current) => (current + 1) % scripts.length);
    }, 4200);
    return () => window.clearInterval(timer);
  }, [manual]);
  const sample = scripts[index] ?? scripts[0]!;
  return (
    <Section id="ocr" heading="Different scripts. The same balance check."
      aside={<a href="https://arxiv.org/html/2611.38018v1" target="_blank" rel="noopener noreferrer">OCRia research ↗</a>}>
      <div className={styles.stage}>
        <div className={styles.copy}>
          <h3 className="t-card-title">Read the page, then rebuild the table.</h3>
          <p>LiteParse reads embedded PDF text first. For scans, OCRia-nano-1 detects text lines and routes each script to a reader. LayoutNet groups the results into rows and columns.</p>
          <div className={styles.choices} role="group" aria-label="Example script">
            {scripts.map((s, i) => (
              <button key={s.lang} type="button" aria-pressed={s === sample} onClick={() => { setManual(true); setIndex(i); }}>{s.label}</button>
            ))}
          </div>
          <p className="t-body-sm">Illustrative labels for the four script families. Open Books still needs a supported statement layout to verify a file.</p>
        </div>
        <div className={styles.demo} aria-live={manual ? "polite" : "off"}>
          <div className={inboxStyles.inbox}>
            {scripts.map((entry, i) => (
              <div key={entry.lang} data-current={i === index}>
                <small>{entry.lang}.pdf</small>
                <bdi lang={entry.lang}>{entry.text}</bdi>
                <span>{i === index ? "→ 5,100.40" : "—"}</span>
              </div>
            ))}
          </div>
          <div className={styles.document} key={sample.lang}>
            <span>01 / SCAN</span>
            <div className={styles.field}>
              <bdi lang={sample.lang}>{sample.text}</bdi>
              <span>5,100.40</span>
            </div>
            <div className={styles.route} aria-hidden="true">+----[ OCR ]----+----[ x, y ]----&gt;</div>
            <span>02 / TEXT &amp; POSITION</span>
            <code dir="ltr"><bdi lang={sample.lang}>{sample.text}</bdi> → 5,100.40</code>
            <span>03 / SUPPORTED LAYOUT</span>
            <code>closing.amount = &quot;5100.40&quot;</code>
          </div>
        </div>
      </div>
      <section className={styles.results} aria-labelledby="ocr-results-title">
        <h3 id="ocr-results-title" className="t-card-title">Ledger-1 Nano benchmarks</h3>
        <p>Published CPU results for LiteParse + OCRia-nano-1, the parser behind Ledger-1 Nano.</p>
        <div className={styles.resultTabs} role="tablist" aria-label="Benchmark views">{resultTabs.map((tab) => <button key={tab} type="button" role="tab" aria-selected={resultTab === tab} onClick={() => setResultTab(tab)}>{tab}</button>)}</div>
        {resultTab === "Overview" ? (
          <div className={styles.scroller} role="region" aria-label="OCR benchmark comparison" tabIndex={0}>
            <table><thead><tr><th scope="col">Metric</th>{parsers.map((p) => <th scope="col" key={p}>{p}</th>)}</tr></thead><tbody>{scores.map(([name, ...values]) => { const winner = bestIndex(values, name.startsWith("BHL")); return <tr key={name}><th scope="row">{name}</th>{values.map((v, i) => <td key={parsers[i]} className={`${i === 0 ? styles.primary : ""} ${i === winner ? styles.best : ""}`}>{v}</td>)}</tr>; })}</tbody></table>
          </div>
        ) : resultTab === "Radar" ? (
          <RadarComparison />
        ) : (() => {
          const [name, ...values] = scores.find(([metric]) => metric === resultTab)!;
          const lower = name.startsWith("BHL");
          const sorted = values.map((value, i) => ({ value: Number(value), i })).sort((a, b) => lower ? a.value - b.value : b.value - a.value);
          const max = Math.max(...values.map(Number));
          return <div className={styles.chart} role="img" aria-label={`${name}, parser results sorted ${lower ? "lowest" : "highest"} first`}>{sorted.map(({ value, i }) => <div className={styles.barItem} key={parsers[i]}><span className={styles.barValue}>{value}</span><div className={styles.barTrack}><i className={styles.bar} style={{ height: `${value / max * 100}%`, background: parserColors[i], animationDelay: `${i * 70}ms` }} /></div><span className={styles.barLabel}>{parsers[i]}</span></div>)}</div>;
        })()}
      </section>
    </Section>
  );
}
