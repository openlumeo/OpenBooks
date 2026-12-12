import type { Metadata } from "next";
import { pageMetadata, siteUrl, statementSummary } from "@/lib/site";
import { StructuredData } from "@/components/structured-data";
import { NavSentinel, LandingNav } from "@/components/landing/landing-nav";
import { Hero, Workflow } from "@/components/landing/hero";
import { Playground } from "@/components/landing/playground";
import { Pipeline } from "@/components/landing/pipeline";
import { DocumentPreview } from "@/components/landing/document-preview";
import { ProofStrip } from "@/components/landing/proof-strip";
import styles from "./landing.module.css";
import { Downloads } from "@/components/landing/downloads";
import { OutputSchema } from "@/components/landing/output-schema";
import { OcrShowcase } from "@/components/landing/ocr-showcase";
import { Architecture } from "@/components/landing/architecture";
import { RunsAnywhere } from "@/components/landing/runs-anywhere";
import { FinanceIndustry } from "@/components/landing/finance-industry";
import { Faq } from "@/components/landing/faq";

const description = statementSummary;

export const metadata: Metadata = pageMetadata({
  title: "Bank Statement Verification for CA Firms | Open Books",
  description,
  path: "/",
});

export default function LandingPage() {
  return (
    <div className="lp-page">
      <div className="lp-atmosphere" aria-hidden="true" />
      <NavSentinel />
      <LandingNav />
      <main id="content">
        <Hero />
        <Playground />
        <ProofStrip />
        <Downloads />
        <section id="how-it-works" className={styles.guide}>
          <h2 className="t-display t-h2">From statement to checked rows.</h2>
          <DocumentPreview />
        </section>
        <FinanceIndustry />
        <div className={styles.verification}>
          <Workflow />
          <OutputSchema />
        </div>
        <OcrShowcase />
        <Pipeline />
        <Architecture />
        <RunsAnywhere />
        <div className={styles.inset}>
          <a id="sdk" className="lp-link" href="/docs">Integration docs →</a>
        </div>
        <Faq />
      </main>
      <StructuredData
        data={{
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "Lumeo",
          url: siteUrl.href,
          "@id": siteUrl.href + "#organization",
        }}
      />
      <StructuredData
        data={{
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: "Open Books by Lumeo",
          "@id": siteUrl.href + "#website",
          publisher: { "@id": siteUrl.href + "#organization" },
          alternateName: "Open Books",
          url: siteUrl.href,
        }}
      />
      <StructuredData
        data={{
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: "Open Books by Lumeo",
          alternateName: "Open Books",
          url: siteUrl.href,
          description,
          "@id": siteUrl.href + "#software",
          publisher: { "@id": siteUrl.href + "#organization" },
          sameAs: ["https://github.com/openlumeo/OpenBooks", "https://www.npmjs.com/package/@lumeo_hq/openbooks"],
          audience: { "@type": "BusinessAudience", audienceType: "Accounting and CA firms" },
          featureList: ["Bank statement extraction", "Closing balance checks", "Source references"],
          applicationCategory: "FinanceApplication",
          operatingSystem: "Web",
        }}
      />
    </div>
  );
}
