"use client";

import { useState } from "react";
import { Button } from "@/components/site/button";
import { formatValue, hundredths } from "./amount";
import styles from "./page.module.css";

const labels = ["Opening balance", "Total credits", "Total debits", "Printed closing balance"];
const emptyValues = ["", "", "", ""];
const sample = ["125000", "7412.50", "3200", "129212.49"];

export function BalanceCheck() {
  const [values, setValues] = useState(emptyValues);
  const amounts = values.map((v, i) => hundredths(v, i === 0 || i === 3));
  const [opening, credits, debits, printed] = amounts;
  const calculated = opening != null && credits != null && debits != null ? opening + credits - debits : null;
  const gap = calculated != null && printed != null ? calculated - printed : null;
  return (
    <div className={styles.check}>
      <div className={styles.fields}>
        {labels.map((label, i) => {
          const invalid = values[i] !== "" && amounts[i] == null;
          return (
            <label key={label}>
              {label}
              <input
                inputMode="decimal"
                value={values[i]}
                placeholder="0.00"
                aria-invalid={invalid}
                aria-describedby={invalid ? "error-" + i : "amount-help"}
                onChange={event => setValues(values.map((v, j) => i === j ? event.target.value : v))}
              />
              {invalid && (
                <span id={"error-" + i} className={styles.error}>
                  {(i === 1 || i === 2) && values[i]?.trim().startsWith("-")
                    ? "Use zero or a positive total."
                    : "Use up to 15 digits and two decimal places, without commas."}
                </span>
              )}
            </label>
          );
        })}
      </div>
      <p className={styles.hint} id="amount-help">Enter rupees without commas. Use up to 15 digits and two decimal places. Only opening and closing balances can be negative.</p>
      <output aria-live="polite" aria-atomic="true" className={styles.result} data-state={gap == null ? "idle" : gap === 0n ? "match" : "mismatch"}>
        <span>Calculated balance</span>
        <strong className="site-mono">{calculated == null ? "—" : formatValue(calculated)}</strong>
        <span className={styles.status}>
          {gap == null ? "Enter all four totals to compare balances." :
            gap === 0n ? "Balances match" :
              <><span className="site-mono">{formatValue(gap < 0n ? -gap : gap)}</span> {gap < 0n ? "below" : "above"} the printed balance</>}
        </span>
      </output>
      <div className={styles.actions}>
        <Button variant="secondary" onClick={() => setValues(sample)}>Try synthetic totals</Button>
        <Button variant="text" arrow={false} onClick={() => setValues(emptyValues)}>Clear values</Button>
      </div>
    </div>
  );
}
