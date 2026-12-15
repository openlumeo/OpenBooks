import Link from "next/link";
import { pageMetadata, siteUrl } from "@/lib/site";
import { PublicPage } from "../public-page";

const page = {
  path: "/tools",
  title: "Open Books tools",
  description: "Check a statement balance, inspect sample rows or connect Open Books to your own software through the command line, Node.js, HTTP API or MCP.",
};
export const metadata = pageMetadata(page);

const tools = [
  { name: "Balance calculator", path: "/bank-statement-calculator", description: "Compare opening and closing balances using totals you enter by hand." },
  { name: "Document playground", path: "/#playground", description: "Run a sample through the engine and inspect the rows behind the result." },
  { name: "Command line", path: "/docs/npm-cli-quickstart", description: "Install Open Books and verify a local file from your terminal." },
  { name: "Node.js", path: "/docs/node", description: "Read structured results and handle refusals in a JavaScript application." },
  { name: "HTTP API", path: "/docs/http-api", description: "Review authentication and request formats for programmatic processing." },
  { name: "MCP server", path: "/docs/mcp", description: "Connect an agent to a local server and grant access to a specific folder." },
];

export default function ToolsPage() {
  return (
    <PublicPage {...page} type="CollectionPage" mainEntity={{
      "@type": "ItemList",
      itemListElement: tools.map(({ name, path }, index) => ({
        "@type": "ListItem", position: index + 1, name, url: new URL(path, siteUrl).href,
      })),
    }}>
      <ol>
        {tools.map(({ name, path, description }) => (
          <li key={path}><h2><Link href={path}>{name}</Link></h2><p>{description}</p></li>
        ))}
      </ol>
    </PublicPage>
  );
}
