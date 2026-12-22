import Link from "next/link";
import { Section } from "@/components/site";
import styles from "./details.module.css";

export function GuidesSection() {
  return (
    <Section id="guides" title="Start with a guide" link={{ href: "/docs", label: "All docs" }}>
      <ul className={styles.guides}>
        <li><Link href="/docs/quickstart">Verify your first bank statement</Link></li>
        <li><Link href="/docs/build-an-importer">Build a bank statement importer</Link></li>
        <li><Link href="/docs/mcp-quickstart-agents">Connect an AI agent to Open Books MCP</Link></li>
      </ul>
    </Section>
  );
}
