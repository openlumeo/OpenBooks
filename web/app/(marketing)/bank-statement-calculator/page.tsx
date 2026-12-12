import Image from "next/image";
import Link from "next/link";
import { StructuredData } from "@/components/structured-data";
import { pageMetadata, siteUrl } from "@/lib/site";
import { BalanceCheck } from "./balance-check";
import styles from "./page.module.css";

const title = "Bank Statement Balance Calculator";
const description = "Check a bank statement’s closing balance from opening balance, credits and debits. Try a ₹1 mismatch example or enter your own totals without uploading a file.";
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
          <h2>Why is my closing balance off by ₹1?</h2>
          <p>In this example, ₹1,000 + ₹6,857 − ₹2,757 gives ₹5,100. The bank reports ₹5,101. The calculated balance is ₹1 lower.</p>
          <p>Check that the dates cover the same period. Compare each row with the original, starting where the running balance first differs. Look for an omitted credit, a duplicate debit or a misread decimal.</p>
          <Link href="/docs/quickstart">Trace a sample transaction to its source</Link>
        </div>
        <Image src="/examples/review.svg" width={340} height={300} alt="Open Books holds the sample export because the calculated and printed balances differ by one rupee." />
      </section>
      <section>
        <h2>Is this a full bank reconciliation?</h2>
        <p>No. This checks the statement’s arithmetic. Two errors can cancel out. To reconcile the account, compare the bank entries with the client ledger and investigate outstanding items.</p>
        <Link href="/#playground">Try Open Books on a sample statement</Link>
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
