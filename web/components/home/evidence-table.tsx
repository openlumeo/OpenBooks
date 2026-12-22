"use client";

import { useId, useState } from "react";
import { DataTable, Section } from "@/components/site";
import { evidenceViews } from "@/lib/claims";
import styles from "./details.module.css";

export function EvidenceTableSection({ benchmark = false }: { benchmark?: boolean }) {
  const [index, select] = useState(0);
  const base = useId();
  const view = evidenceViews[index] ?? evidenceViews[0];
  const speed = view.label === "Speed";
  const labels = speed ? ["Input", "Runs", "Median", "95th percentile"] : ["Suite", "Files", "Result", "Wrong releases"];

  return (
    <Section id="benchmarks" title={benchmark ? "Engine evidence" : "How it scores on synthetic files"}
      intro="Every result below comes from synthetic statements. Real client statements have not been scored yet."
      link={benchmark ? undefined : { href: "/benchmark", label: "Agent benchmark" }}>
      <div className={styles.tabs} role="tablist" aria-label="Synthetic evidence">
        {evidenceViews.map(({ label }, i) => (
          <button type="button" role="tab" key={label} id={base + i} aria-controls={base}
            aria-selected={i === index} tabIndex={i === index ? 0 : -1}
            onClick={() => select(i)}
            onKeyDown={event => {
              const n = evidenceViews.length;
              const keys: Record<string, number> = { Home: 0, End: n - 1, ArrowLeft: (i + n - 1) % n, ArrowRight: (i + 1) % n };
              const next = keys[event.key];
              if (next === undefined) return;
              event.preventDefault();
              select(next);
              document.getElementById(base + next)?.focus();
            }}>{label}</button>
        ))}
      </div>
      <div id={base} role="tabpanel" tabIndex={0} aria-labelledby={base + index}>
        <DataTable caption={view.label + " · synthetic data"} captionVisible={false}
          columns={labels.map((label, i) => ({ label, key: String(i), numeric: i === 1 || i === 3 || (speed && i === 2), highlight: !speed && i === 3 }))}
          rows={view.rows.map(([suite, files, result, wrong]) => ({
            cells: { "0": suite, "1": files, "2": result, "3": wrong },
          }))}
          footnote={view.note} />
      </div>
    </Section>
  );
}
