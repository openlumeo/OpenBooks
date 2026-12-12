"use client";

import Link from "next/link";
import { useState } from "react";
import styles from "./output-schema.module.css";

const money = (paise: number) => (paise / 100).toFixed(2);

export function OutputSchema() {
  const [changed, setChanged] = useState(false);
  const opening = 100000;
  const credit = changed ? 685826 : 685726;
  const debits = 275686;
  const stated = 510040;
  const calculated = opening + credit - debits;
  const matches = calculated === stated;
  const excerpt = matches ? {
    status: "ok",
    closing: money(calculated)
  } : {
    status: "refused",
    code: "BALANCE_MISMATCH",
    computed: money(calculated)
  };

  return (
    <section id="output" aria-labelledby="balance-title" className={styles.panel} data-match={matches}>
        <div className={styles.source}>
          <h3 id="balance-title">What happens when one rupee is off?</h3>
          <Link className="lp-link" href="/docs/output-contract">Output contract →</Link>
          <dl>
            <div><dt>Opening balance</dt><dd>{money(opening)}</dd></div>
            <div className={styles.credit}><dt>Total credits</dt><dd>{money(credit)}</dd></div>
            <div><dt>Total debits</dt><dd>{money(debits)}</dd></div>
            <div><dt>Printed balance</dt><dd>{money(stated)}</dd></div>
            <div><dt>Calculated balance</dt><dd>{money(calculated)}</dd></div>
          </dl>
          <button type="button" className="btn btn-secondary-landing" onClick={() => setChanged(!changed)}>
            {changed ? "Restore original credit" : "Add ₹1 to the credit"}
          </button>
        </div>
        <figure className={styles.figure}>
          <figcaption className="t-mono">JSON preview</figcaption>
          <pre>{JSON.stringify(excerpt, null, 2).split(/(0+)/).map((part, index) =>
            index % 2 ? <strong key={index}>{part}</strong> : part
          )}</pre>
        </figure>
        <div className={styles.result} role="status">
          {matches ? "Balance verified" : "₹1 mismatch · Export blocked"}
        </div>
    </section>
  );
}
