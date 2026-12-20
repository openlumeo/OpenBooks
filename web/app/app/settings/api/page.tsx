import { AccountHeader } from "@/components/paper/account-header";
import Link from "next/link";
import { ApiSettings } from "./settings";
import styles from "./settings.module.css";

export const metadata = { title: "API keys and usage", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <div>
      <AccountHeader workspace />
      <main id="content" className={styles.page}>
        <h1>API keys and usage</h1>
        <p>Connect a server to Open Books. Use a different key for each integration so you can revoke access separately.</p>
        <ApiSettings />
        <section>
          <h2>Check your connection</h2>
          <p>Save your key on your server as <code>OPENBOOKS_API_KEY</code>. Keep it out of client code and shared logs.</p>
          <pre><code>{'curl -H "Authorization: Bearer $OPENBOOKS_API_KEY" https://books.openlumeo.com/api/v1/usage'}</code></pre>
          <Link href="/docs/http-api">Read the HTTP API guide</Link>
        </section>
      </main>
    </div>
  );
}
