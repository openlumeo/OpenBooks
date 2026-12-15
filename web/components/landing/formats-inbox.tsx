import Link from "next/link";
import { Section } from "./section";
import sectionStyles from "./section.module.css";
import styles from "./formats-inbox.module.css";
import { KIND_LABEL } from "@/lib/ledger";
import type { BatchKind } from "@/lib/types";

const ROWS: readonly { file: string; layout: string; kind: BatchKind; result: string; ok: boolean }[] = [
  { file: "statement_jan.csv", layout: "bank_csv.v1", kind: "statement", result: "Released", ok: true },
  { file: "statement_tampered.csv", layout: "bank_csv.v1", kind: "statement", result: "Refused: BALANCE_MISMATCH", ok: false },
  { file: "statement_jan.pdf", layout: "bank_statement_pdf.v1", kind: "statement", result: "Released", ok: true },
  { file: "statement.mt940", layout: "mt940.v1", kind: "statement", result: "Released", ok: true },
  { file: "razorpay_settlement.csv", layout: "razorpay_settlement.v1", kind: "settlement", result: "Released", ok: true },
  { file: "form_26as.csv", layout: "tds_26as.v1", kind: "tax_statement", result: "Released", ok: true },
  { file: "trial_balance.xlsx", layout: "trial_balance.v1", kind: "trial_balance", result: "Released", ok: true },
];

const COLUMNS = ["File", "Detected layout", "Kind", "Result"] as const;

export function FormatsInbox() {
  return (
    <Section
      id="formats"
      aside={<Link href="/docs/supported-formats-and-limits">Supported formats →</Link>}
      heading="Many formats in, one schema out."
    >
      <p className={`t-lede ${sectionStyles.lede}`}>
        Bank exports, gateway settlements, tax forms and workbooks are read into the same openbooks.v1 document.
      </p>
      <figure className={`lp-glass ${styles.figure}`}>
        <figcaption className="t-mono">inbox</figcaption>
        <table className={styles.table}>
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r.file} data-ok={r.ok}>
                <td>{r.file}</td>
                <td>{r.layout}</td>
                <td>{KIND_LABEL[r.kind]}</td>
                <td>
                  <span className={styles.result}>{r.result}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </figure>
    </Section>
  );
}
