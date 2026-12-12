"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, FileText, Columns3, Calculator, Braces } from "lucide-react";
import { Section } from "./section";
import styles from "./architecture.module.css";

const stages = [
  { title: "Read", icon: FileText, rows: [["Source", "January.pdf"], ["Page", "01"], ["Closing balance", "₹5,100.40"]] },
  { title: "Map", icon: Columns3, rows: [["Opening", "1,000.00"], ["Credits", "+6,857.26"], ["Debits", "−2,756.86"]] },
  { title: "Verify", icon: Calculator, rows: [["Calculated", "5,100.40"], ["Printed", "5,100.40"], ["Difference", "₹0.00"]] },
  { title: "Release", icon: Braces, rows: [] },
];

export function Architecture() {
  const [active, setActive] = useState(0);
  const [manual, setManual] = useState(false);
  useEffect(() => {
    if (manual) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const timer = window.setInterval(() => {
      if (!document.hidden && !motion.matches) setActive(i => (i + 1) % stages.length);
    }, 3400);
    return () => clearInterval(timer);
  }, [manual]);

  return (
    <Section id="architecture" heading="How Open Books verifies a file."
      aside={<Link className="lp-link" href="/docs/architecture">Architecture guide →</Link>}>
      <p className="t-lede">Follow a statement from the first page to verified JSON. If the totals disagree, Open Books returns a refusal code.</p>
      <div className={styles.flow} role="group" aria-label="Sample verification stages">
        {stages.map(({title, icon: Icon, rows}, i) => (
          <div key={title} className={styles.stage} data-active={active === i}>
            <button type="button" aria-expanded={active === i} aria-controls={`detail-${i}`}
              onClick={() => { setManual(true); setActive(i); }}>
              {i < active ? <Check size={18} /> : <Icon size={18} />}
              {title}
            </button>
            <div id={`detail-${i}`} className={styles.drawer} aria-hidden={active !== i}>
              <div>
                {rows.length ? <dl>{rows.map(([key,value]) =>
                  <div key={key}><dt>{key}</dt><dd>{value}</dd></div>
                )}</dl> : <pre>{JSON.stringify({ status: "ok", closing: "5100.40", currency: "INR" }, null, 2)}</pre>}
              </div>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}
