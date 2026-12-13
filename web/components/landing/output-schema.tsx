"use client";

import Link from "next/link";
import { useState } from "react";
import styles from "./output-schema.module.css";

export function OutputSchema() {
  const [changed, setChanged] = useState(false);
  const opening = 1200;
  const credit = changed ? 6587 : 6857;
  const debits = 2757;
  const stated = 5300;
  const calculated = opening + credit - debits;
  const matches = calculated === stated;
  const excerpt = matches ? {
    status: "ok",
    result: calculated
  } : {
    status: "refused",
    code: "BALANCE_MISMATCH",
    computed: calculated
  };

  return (
    <section id="output" aria-labelledby="balance-title" className={styles.panel} data-match={matches}>
        <div className={styles.source}>
          <h3 id="balance-title">What happens when two digits are swapped?</h3>
          <Link className="lp-link" href="/docs/output-contract">Output contract →</Link>
          <dl>
            <div><dt>Input value 1</dt><dd>{opening}</dd></div>
            <div className={styles.credit}><dt>Input value 2</dt><dd>{credit}</dd></div>
            <div><dt>Input value 3</dt><dd>{debits}</dd></div>
            <div><dt>Expected result</dt><dd>{stated}</dd></div>
            <div><dt>Calculated result</dt><dd>{calculated}</dd></div>
          </dl>
          <button type="button" className="btn btn-secondary-landing" onClick={() => setChanged(!changed)}>
            {changed ? "Restore digits" : "Swap two digits"}
          </button>
        </div>
        <figure className={styles.figure}>
          <figcaption className="t-mono">JSON preview</figcaption>
          <pre>{JSON.stringify(excerpt, null, 2).split(/(0+)/).map((part, index) =>
            index % 2 ? <strong key={index}>{part}</strong> : part
          )}</pre>
        </figure>
        <div className={styles.result} role="status">
          {matches ? "Totals match" : "Values do not match · Export blocked"}
        </div>
    </section>
  );
}
