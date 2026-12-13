import type { Metadata } from "next";
import { pageMetadata, siteUrl, statementSummary } from "@/lib/site";
import { StructuredData } from "@/components/structured-data";
import { NavSentinel, LandingNav } from "@/components/landing/landing-nav";
import { Hero, Workflow } from "@/components/landing/hero";
import { Playground } from "@/components/landing/playground";
import { Pipeline } from "@/components/landing/pipeline";
import { ProofStrip } from "@/components/landing/proof-strip";
import { Downloads } from "@/components/landing/downloads";
import { Products } from "@/components/landing/products";
import { FinanceIndustry } from "@/components/landing/finance-industry";
import { OutputSchema } from "@/components/landing/output-schema";
import { OcrShowcase } from "@/components/landing/ocr-showcase";
import { Faq } from "@/components/landing/faq";
import { FinalCta } from "@/components/landing/final-cta";
import styles from "./landing.module.css";

const description = statementSummary;

export const metadata: Metadata = pageMetadata({
  title: "Financial Statement Verification | Open Books",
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
        <Pipeline />
        <ProofStrip />
        <Downloads />
        <div className={styles.inset}>
          <nav id="sdk" aria-label="Developer documentation" className="lp-link">
            Developer docs: <a href="/docs/http-api">HTTP API</a> · <a href="/docs/mcp">MCP</a> · <a href="/docs/node">Node.js</a>
          </nav>
        </div>
        <Products />
        <FinanceIndustry />
        <div className={styles.guide}>
          <Workflow />
          <OutputSchema />
        </div>
        <OcrShowcase />
        <Faq />
        <FinalCta />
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
          audience: { "@type": "BusinessAudience", audienceType: "People and teams reviewing financial statements" },
          featureList: ["Financial statement verification", "Source tracing", "Misplaced value detection", "Arithmetic checks"],
          applicationCategory: "FinanceApplication",
          operatingSystem: "Web",
        }}
      />
    </div>
  );
}
