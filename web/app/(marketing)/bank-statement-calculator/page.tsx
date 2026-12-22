import Image from "next/image";
import { Accordion, FinalCta, KVList, Section, SitePage } from "@/components/site";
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
    <SitePage
      title="Balance calculator"
      description={description}
      lead="Use totals from the same statement period. The calculation runs in your browser with no file upload."
    >
      <Section as="div" id="calculator" className={styles.mat}>
        <BalanceCheck />
      </Section>
      <Section id="limits" title="What it handles" intro="The calculator converts rupees into whole paise before adding and subtracting.">
        <KVList size="md" rows={[
          { key: "Amounts", value: "Up to 15 digits and 2 decimal places", mono: false },
          { key: "Opening and closing balances", value: "Positive, negative or zero", mono: false },
          { key: "Credit and debit totals", value: "Positive or zero", mono: false },
        ]} />
      </Section>
      <Section id="mismatch" title="What can cause a balance mismatch?" intro="A misplaced value, missing entry, duplicate row or misread decimal can change the closing balance.">
        <div className={styles.example}>
          <p>Check that both totals cover the same dates. Compare each row with the original, starting where the running balance first differs. A debit recorded as a credit changes the balance twice over.</p>
          <Image src="/examples/review.svg" width={340} height={300} alt="Statement review showing a value shifted into the wrong column and flagged for a source check." />
        </div>
      </Section>
      <Section id="verification" title="How Open Books checks a whole statement" intro="The engine checks individual transactions against figures printed on the statement." link={{ href: "/docs/how-verification-works", label: "Verification guide" }}>
        <KVList size="md" rows={[
          { key: "Detect", value: "Identify a supported layout.", mono: false },
          { key: "Parse", value: "Read the transaction rows and printed balances.", mono: false },
          { key: "Normalise", value: "Convert dates and amounts into consistent values.", mono: false },
          { key: "Balance", value: "Verify the arithmetic or return a refusal.", mono: false },
        ]} />
      </Section>
      <Section id="faq" title="Frequently asked questions">
        <Accordion items={[
          { question: "Is this a full bank reconciliation?", answer: "No. This checks the statement’s arithmetic. Two errors can cancel out. Compare the bank entries with the client ledger and investigate outstanding items to reconcile the account." },
          { question: "How do I enter an overdraft?", answer: "Use a minus sign before a negative opening or closing balance. Enter debits as a positive total because the calculator subtracts them." },
          { question: "Where do my totals go?", answer: "The calculator works in your browser. It does not upload your totals. Use Clear values to reset the fields." },
        ]} />
      </Section>
      <FinalCta lead="Check the rows behind the totals." primary={{ href: "/#playground", label: "Run the whole statement" }} />
      <StructuredData data={{
        "@context": "https://schema.org", "@type": "WebApplication",
        name: title, description, url: new URL(path, siteUrl).href,
        applicationCategory: "FinanceApplication", operatingSystem: "Any",
        isAccessibleForFree: true, publisher: { "@id": siteUrl.href + "#organization", name: "Lumeo", "@type": "Organization" },
      }} />
    </SitePage>
  );
}
