import { Braces, CircleCheck } from "lucide-react";
import styles from "./parse-loop.module.css";

const fields = [
  { key: "opening", label: "Opening balance", amount: 100000 },
  { key: "credits", label: "Total credits", amount: 685726 },
  { key: "debits", label: "Total debits", amount: 275686 },
  { key: "closing", label: "Closing balance", amount: 510040 },
] as const;
const [opening, credits, debits, closing] = fields;
const matches = opening.amount + credits.amount - debits.amount === closing.amount;
const printed = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function ParseLoop() {
  return (
    <figure className={styles.loop} aria-label="Sample statement and extracted JSON">
      <div className={styles.watermark} aria-hidden="true" />
      <div className={styles.stack}>
        <div className={styles.sheet}>
          <header>
            <span className={styles.logo} aria-hidden="true" />
            <strong>Account statement</strong>
            <span className={styles.barcode} aria-hidden="true" />
          </header>
          <div className={styles.meta}><span>January 2026</span><span>INR</span></div>
          <div className={styles.rows}>
            {fields.map(({ key, label, amount }) => (
              <div key={key} className={styles.row}>
                <span>{label}</span>
                <strong>{printed.format(amount / 100)}</strong>
                <span className={styles.sourceBox} aria-hidden="true" />
              </div>
            ))}
            <span className={styles.beam} aria-hidden="true" />
          </div>
          <div className={styles.stub} aria-hidden="true" />
        </div>
      </div>
      <svg className={styles.connectors} viewBox="0 0 540 504" aria-hidden="true">
        <path d="M365 122 C430 122 350 341 278 341" />
        <path d="M365 162 C430 162 350 362 278 362" />
        <path d="M365 202 C430 202 350 383 278 383" />
        <path d="M365 242 C430 242 350 404 278 404" />
      </svg>
      <div className={styles.code}>
        <header><Braces size={16} aria-hidden="true" /> JSON preview <span>Page 1</span></header>
        <div className={styles.values}>
          {"{"}
          {fields.map(({ key, amount }, i) => (
            <div key={key} className={styles.line}>
              <span className={styles.jsonPair}>
                "{key}"{": "}<strong>{(amount / 100).toFixed(2)}</strong>{i < fields.length - 1 && ","}
              </span><small>number ✓</small>
            </div>
          ))}
          {"}"}
        </div>
        <div className={styles.proof}>
          {matches ? <><CircleCheck size={15} aria-hidden="true" /> Types valid · Balance verified</> : "Balance mismatch"}
        </div>
      </div>
    </figure>
  );
}
