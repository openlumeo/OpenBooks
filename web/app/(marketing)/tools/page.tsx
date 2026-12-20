import { ButtonLink, FinalCta, Section, SitePage, SpecCards } from "@/components/site";
import { pageMetadata, siteUrl } from "@/lib/site";

const page = {
  path: "/tools",
  title: "Open Books tools",
  description: "Check a statement balance, inspect sample rows or connect Open Books to your own software through the command line, Node.js, HTTP API or MCP.",
};
export const metadata = pageMetadata(page);

const browserTools = [
  {
    title: "Balance calculator",
    description: "Compare opening and closing balances using totals you enter by hand.",
    link: { href: "/bank-statement-calculator", label: "Check a balance" },
  },
  {
    title: "Document playground",
    description: "Run a sample through the engine and inspect the rows behind the result.",
    link: { href: "/#playground", label: "Try a sample" },
  },
];

const developerTools = [
  {
    title: "Command line",
    description: "Install Open Books and verify a local file from your terminal.",
    link: { href: "/docs/npm-cli-quickstart", label: "CLI quickstart" },
  },
  {
    title: "Node.js",
    description: "Read structured results and handle refusals in a JavaScript application.",
    link: { href: "/docs/node", label: "Node.js guide" },
  },
  {
    title: "HTTP API",
    badge: "Preview",
    description: "Review authentication and request formats before connecting a service.",
    link: { href: "/docs/http-api", label: "API reference" },
  },
  {
    title: "MCP server",
    description: "Connect an agent to a local server and grant access to a specific folder.",
    link: { href: "/docs/mcp", label: "MCP setup" },
  },
];

export default function ToolsPage() {
  return (
    <SitePage
      {...page}
      title="Tools"

      intro={<ButtonLink href="/bank-statement-calculator">Check a balance</ButtonLink>}
      type="CollectionPage"
      mainEntity={{
        "@type": "ItemList",
        itemListElement: [...browserTools, ...developerTools].map(({ title, link }, index) => ({
          "@type": "ListItem", position: index + 1, name: title, url: new URL(link.href, siteUrl).href,
        })),
      }}
    >
      <Section id="browser" title="Use in the browser" intro="Check totals by hand or see how a full statement gets verified.">
        <SpecCards cards={browserTools} />
      </Section>
      <Section id="code" title="Use from code" intro="Choose the interface that fits your workflow, from one local file to a batch." link={{ href: "/docs", label: "Documentation" }}>
        <SpecCards cards={developerTools} />
      </Section>
      <FinalCta lead="Ready to check your own files?" primary={{ href: "/app", label: "Open workspace" }} />
    </SitePage>
  );
}
