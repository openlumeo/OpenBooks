import { features } from "@/lib/claims";
import type { Metadata } from "next";
import { pageMetadata, siteUrl, statementSummary } from "@/lib/site";
import { StructuredData } from "@/components/structured-data";
import { HomeHero } from "@/components/home/home-hero";
import { NpmDownloads } from "@/components/home/npm-downloads";
import { DemoPanel } from "@/components/home/demo-panel";
import { FormatsMarquee } from "@/components/home/formats-marquee";
import { PropertyGrid } from "@/components/home/property-grid";
import { WorkflowSection } from "@/components/home/scenes/workflow-section";
import { OutcomesSection } from "@/components/home/outcomes-section";
import { IntegrationSection } from "@/components/home/integration-section";
import { EvidenceTableSection } from "@/components/home/evidence-table";
import { EvidenceSection } from "@/components/home/scenes/evidence-section";
import { ChecksSection } from "@/components/home/scenes/checks-section";
import { ConventionsSection } from "@/components/home/scenes/conventions-section";
import { ArchitectureSection } from "@/components/home/scenes/architecture-section";
import { DeploymentSection } from "@/components/home/deployment-section";
import { GuidesSection } from "@/components/home/guides-section";
import { HomeFaq } from "@/components/home/home-faq";

const description = statementSummary;

export const metadata: Metadata = pageMetadata({
  title: "Bank statements to proven JSON",
  description,
  path: "/",
});

export default function LandingPage() {
  return (
    <>
      <main id="content" className="home">
        <HomeHero />
        <NpmDownloads />
        <DemoPanel />
        <div className="site-col paper-index">
          <div id="announcement" className="paper-shortcuts">
            <a href="/bank-statement-calculator">Balance calculator →</a>
            <a href="/benchmark">Benchmark →</a>
            <a href="/docs">Documentation →</a>
          </div>
          <details>
            <summary>Supported files and formats</summary>
            <FormatsMarquee />
            <PropertyGrid />
            <ConventionsSection />
          </details>
          <details>
            <summary>How verification works</summary>
            <WorkflowSection />
            <ChecksSection />
            <EvidenceSection />
            <OutcomesSection />
          </details>
          <details>
            <summary>Software integrations</summary>
            <IntegrationSection />
            <DeploymentSection />
          </details>
          <details>
            <summary>Benchmarks and model limits</summary>
            <EvidenceTableSection />
            <ArchitectureSection />
          </details>
          <details>
            <summary>Guides and common questions</summary>
            <GuidesSection />
            <HomeFaq />
          </details>
        </div>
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
          featureList: features,
          applicationCategory: "FinanceApplication",
          operatingSystem: "Web",
        }}
      />
    </>
  );
}
