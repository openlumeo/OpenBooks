"use client";

import { useState } from "react";
import styles from "./page.module.css";

const labels = ["Opening balance", "Total credits", "Total debits", "Printed closing balance"];
const example = ["1000", "6857", "2757", "5101"];

function paise(value: string, signed: boolean) {
  const match = /^(-?)(\d{1,15})(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match?.[2] || match[1] === undefined || (!signed && match[1])) return null;
  return BigInt(match[1] + match[2] + (match[3] ?? "").padEnd(2, "0"));
}

function money(amount: bigint) {
  const value = amount < 0 ? -amount : amount;
  return (amount < 0 ? "−₹" : "₹") + (value / BigInt(100)).toLocaleString("en-IN") +
    "." + String(value % BigInt(100)).padStart(2, "0");
}

export function BalanceCheck() {
  const [values, setValues] = useState(example);
  const [opening, credits, debits, printed] = values.map((v, i) => paise(v, i === 0 || i === 3));
  const calculated = opening != null && credits != null && debits != null ? opening + credits - debits : null;
  const gap = calculated != null && printed != null ? calculated - printed : null;
  return (
    <section className={styles.check} aria-label="Check your totals">
      <p>Enter INR amounts without commas. Use positive totals for credits and debits. The calculation runs in your browser.</p>
      <div className={styles.fields}>
        {labels.map((label, i) => (
          <label key={label}>{label}
            <input inputMode={i === 1 || i === 2 ? "decimal" : "text"} value={values[i]}
              aria-invalid={paise(values[i] ?? "", i === 0 || i === 3) == null}
              onChange={event => setValues(values.map((v, j) => i === j ? event.target.value : v))} />
          </label>
        ))}
      </div>
      <output aria-live="polite">
        {gap == null || calculated == null ? "Enter all four amounts with up to 15 digits and two decimal places." :
          <>Calculated balance <strong>{money(calculated)}</strong> · {gap === BigInt(0) ? "Balances match" :
            money(gap < 0 ? -gap : gap) + (gap < 0 ? " below" : " above") + " the printed balance"}</>}
      </output>
      <button type="button" onClick={() => setValues(example)}>Restore example</button>
    </section>
  );
}
