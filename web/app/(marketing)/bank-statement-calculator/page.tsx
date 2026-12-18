import Image from "next/image";
import Link from "next/link";
import { StructuredData } from "@/components/structured-data";
import { pageMetadata, siteUrl } from "@/lib/site";
import { BalanceCheck } from "./balance-check";
import styles from "./page.module.css";

const title = "Bank Statement Balance Calculator";
const description = "Check a bank statement’s closing balance from opening balance, credits and debits. Enter your own totals without uploading a file.";
const path = "/bank-statement-calculator";
export const metadata = pageMetadata({ title, description, path });

export default function CalculatorPage() {
  return (
    <main className={styles.page} id="content">
      <Link href="/">Open Books by Lumeo</Link>
      <h1>{title}</h1>
      <p>Start with the opening balance, add all credits and subtract all debits. Compare the result with the closing balance printed on the same statement.</p>
      <BalanceCheck />
      <section className={styles.example}>
        <div>
          <h2>What can cause a balance mismatch?</h2>
          <p>A misplaced value, omitted entry, duplicate entry or misread decimal can change the calculated balance.</p>
          <p>Check that the dates cover the same period. Compare each row with the original, starting where the running balance first differs. Trace the value to its source before exporting.</p>
          <Link href="/docs/quickstart">Trace a sample transaction to its source</Link>
        </div>
        <Image src="/examples/review.svg" width={340} height={300} unoptimized alt="Statement review showing a value shifted into the wrong column and flagged for a source check." />
      </section>
      <section>
        <h2>Is this a full bank reconciliation?</h2>
        <p>No. This checks the statement’s arithmetic. Two errors can cancel out. To reconcile the account, compare the bank entries with the client ledger and investigate outstanding items.</p>
        <Link href="/get-started">Try Open Books on a sample statement</Link>
      </section>
      <StructuredData data={{
        "@context": "https://schema.org", "@type": "WebApplication",
        name: title, description, url: new URL(path, siteUrl).href,
        applicationCategory: "FinanceApplication", operatingSystem: "Any",
        isAccessibleForFree: true, publisher: { "@id": siteUrl.href + "#organization", name: "Lumeo", "@type": "Organization" },
      }} />
    </main>
  );
}
