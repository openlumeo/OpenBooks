import Link from "next/link";
import { ApiSettings } from "./settings";
import styles from "./settings.module.css";

export const metadata = { title: "API keys and usage", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <main id="content" className={styles.page}>
      <Link href="/app">← Workspace</Link>
      <h1>API keys and usage</h1>
      <p>Connect a server to Open Books. Use a different key for each integration so you can revoke access separately.</p>
      <ApiSettings />
      <section>
        <h2>Check your connection</h2>
        <p>Save your key on your server as <code>OPENBOOKS_API_KEY</code>. Keep it out of client code and shared logs. Send a descriptive <code>User-Agent</code> header if an HTTP library is blocked at the edge (for example Cloudflare 403/1010).</p>
        <pre><code>{'curl -A "my-app/1.0" -H "Authorization: Bearer $OPENBOOKS_API_KEY" https://books.openlumeo.com/api/v1/usage'}</code></pre>
        <p>Remember: an HTTP 2xx on a run submission means it was accepted, not that the document was released. Inspect the final stream status before treating a file as verified.</p>
        <Link href="/docs/http-api">Read the HTTP API guide</Link>
      </section>
    </main>
  );
}
