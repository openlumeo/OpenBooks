import type { Metadata } from "next";
import { AgentOnboarding } from "@/components/onboard/agent-onboarding";
import styles from "@/components/onboard/onboard.module.css";
import { StructuredData } from "@/components/structured-data";
import { pageMetadata, siteUrl } from "@/lib/site";

const title = "Connect your AI agent to Open Books";
const description =
  "Connect Claude, Cursor, VS Code, Codex and other MCP agents to Open Books, then check the install with a sample statement.";

export const metadata: Metadata = pageMetadata({ title, description, path: "/get-started" });

export default function GetStartedPage() {
  return (
    <main id="content" className={styles.page}>
      <h1 className={styles.heading}>Welcome! Getting started</h1>
      <AgentOnboarding />
      <StructuredData
        data={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: title,
          description,
          url: new URL("/get-started", siteUrl).href,
          isPartOf: { "@type": "WebSite", name: "Open Books by Lumeo", url: siteUrl.href },
        }}
      />
    </main>
  );
}
