/**
 * SiteFooter: the only full-width tinted band on the marketing site
 * (--surface-2). Inner width is the 48rem column. Lockup + one-line statement,
 * then four link columns in Interfaze's shape (Product / Tools / Developers /
 * Company), then a hairline-topped bottom row.
 *
 *   <SiteFooter />         // rendered once by app/(marketing)/layout.tsx
 *
 * Every internal href was checked against web/app and web/content/docs.
 * Columns are exported as SITE_FOOTER_COLUMNS for tests and sitemaps.
 */
import { BrandLockup } from "@/components/brand/brand-lockup";
import Link from "next/link";
import { SmartLink } from "./smart-link";
import styles from "./site-footer.module.css";

export type FooterColumn = {
  heading: string;
  links: ReadonlyArray<{ href: string; label: string }>;
};

export const SITE_FOOTER_COLUMNS: ReadonlyArray<FooterColumn> = [
  {
    heading: "Product",
    links: [
      { href: "/app", label: "Workspace" },
      { href: "/get-started", label: "Get started" },
      { href: "/benchmark", label: "Benchmark" },
      { href: "/download", label: "Download" },
    ],
  },
  {
    heading: "Tools",
    links: [
      { href: "/tools", label: "Tools" },
      { href: "/bank-statement-calculator", label: "Balance calculator" },
    ],
  },
  {
    heading: "Developers",
    links: [
      { href: "/docs", label: "Docs" },
      { href: "/docs/http-api", label: "HTTP API" },
      { href: "/docs/mcp", label: "MCP server" },
      { href: "/llms.txt", label: "Docs for AI agents" },
    ],
  },
  {
    heading: "Company",
    links: [
      { href: "/about", label: "About" },
      { href: "/contact", label: "Contact" },
      { href: "https://github.com/openlumeo/OpenBooks", label: "GitHub" },
    ],
  },
];

export function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className={styles.footer}>
      <div className={`site-col ${styles.inner}`}>
        <div className={styles.top}>
          <div className={styles.brand}>
            <Link href="/" className={styles.brandLink} aria-label="Open Books by Lumeo, home">
              <BrandLockup markSize={22} />
            </Link>
            <p className={styles.statement}>
              Review bank statements, trace values to their source and investigate inconsistencies.
            </p>
          </div>
          <nav aria-label="Footer" className={styles.cols}>
            {SITE_FOOTER_COLUMNS.map((column) => (
              <div key={column.heading} className={styles.col}>
                <h2 className={styles.heading}>{column.heading}</h2>
                <ul className={styles.list}>
                  {column.links.map((link) => (
                    <li key={link.href}>
                      <SmartLink href={link.href} className={styles.link}>
                        {link.label}
                      </SmartLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className={styles.bottom}>
          <span>&copy; {year} Lumeo</span>
          <span className={styles.bottomEnd}>
            <span>Open Books by Lumeo</span>
            <Link href="/docs/data-handling" className={styles.link}>
              Data handling
            </Link>
          </span>
        </div>
      </div>
    </footer>
  );
}
