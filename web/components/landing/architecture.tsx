"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, FileText, Columns3, Calculator, Braces } from "lucide-react";
import { Section } from "./section";
import styles from "./architecture.module.css";

const stages = [
  { title: "Read", icon: FileText, rows: [["Source", "sample.pdf"], ["Page", "01"], ["Final value", "5,100"]] },
  { title: "Map", icon: Columns3, rows: [["Starting value", "1,000"], ["Added values", "+6,857"], ["Removed values", "−2,757"]] },
  { title: "Verify", icon: Calculator, rows: [["Calculated", "5,100"], ["Printed", "5,100"], ["Difference", "0"]] },
  { title: "Release", icon: Braces, rows: [] },
];

export function Architecture() {
  const [active, setActive] = useState(0);


  return (
    <Section id="architecture" heading="From statement page to checked JSON."
      aside={<Link className="lp-link" href="/docs/architecture">Architecture guide →</Link>}>
      <p className="t-lede">Extract fields, map values, and check starting value + added values − removed values against the printed result. A mismatch returns a refusal code.</p>
      <div className={styles.flow} role="group" aria-label="Sample verification stages">
        {stages.map(({title, icon: Icon, rows}, i) => (
          <div key={title} className={styles.stage} data-active={active === i}>
            <button type="button" aria-expanded={active === i} aria-controls={`detail-${i}`}
              onClick={() => { setActive(i); }}>
              {i < active ? <Check size={18} /> : <Icon size={18} />}
              {title}
            </button>
            <div id={`detail-${i}`} className={styles.drawer} aria-hidden={active !== i}>
              <div>
                {rows.length ? <dl>{rows.map(([key,value]) =>
                  <div key={key}><dt>{key}</dt><dd>{value}</dd></div>
                )}</dl> : <pre>{JSON.stringify({ status: "ok", result: 5100 }, null, 2)}</pre>}
              </div>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}
