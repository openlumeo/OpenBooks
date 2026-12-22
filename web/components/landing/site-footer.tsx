import Link from "next/link";
import { BrandLockup } from "@/components/brand/brand-lockup";
import styles from "./site-footer.module.css";

export function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.top}>
          <div className={styles.brand}>
            <BrandLockup markSize={24} />
            <p className={styles.statement}>
              Financial data, traceable to the source.
            </p>
          </div>
          <nav aria-label="Footer" className={styles.cols}>
            <div className={styles.col}>
              <h2 className={styles.heading}>Product</h2>
              <ul className={styles.list}>
                <li><Link href="/tools" className={styles.link}>Tools</Link></li>
                <li><Link href="/about" className={styles.link}>About</Link></li>
                <li><Link href="/contact" className={styles.link}>Contact</Link></li>
                <li><Link href="/bank-statement-calculator" className={styles.link}>Balance calculator</Link></li>
                <li>
                  <Link href="/app" className={styles.link}>
                    Workspace
                  </Link>
                </li>
                <li>
                  <Link href="/get-started" className={styles.link}>
                    Get started
                  </Link>
                </li>
                <li>
                  <Link href="/benchmark" className={styles.link}>
                    Benchmark
                  </Link>
                </li>
              </ul>
            </div>
            <div className={styles.col}>
              <h2 className={styles.heading}>Developers</h2>
              <ul className={styles.list}>
                <li>
                  <Link href="/docs" className={styles.link}>
                    Docs
                  </Link>
                </li>
                <li><Link href="/docs/data-handling" className={styles.link}>Data handling</Link></li>
                <li>
                  <Link href="/docs/model" className={styles.link}>
                    Model and limits
                  </Link>
                </li>
                <li>
                  <Link href="/llms.txt" className={styles.link}>
                    Docs for AI agents
                  </Link>
                </li>
                <li>
                  <a
                    href="https://mcprush.com/to/openbooks-mcp?ref=badge"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.link}
                  >
                    MCP server
                  </a>
                </li>
              </ul>
            </div>
            <div className={styles.col}>
              <h2 className={styles.heading}>Lumeo</h2>
              <ul className={styles.list}>
                <li><a className={styles.link} href="https://openlumeo.com">Lumeo ↗</a></li>
                <li><a className={styles.link} href="https://github.com/openlumeo/OpenBooks">GitHub ↗</a></li>
                <li><a className={styles.link} href="https://www.npmjs.com/package/@lumeo_hq/openbooks">npm ↗</a></li>
                <li><a className={styles.link} href="https://cal.com/sohom-lumeo/lumeo-introduction">Book a call ↗</a></li>
              </ul>
            </div>
          </nav>
        </div>

        <div className={styles.bottom}>
          <span>&copy; {year} Lumeo · Made in India</span>
        </div>
      </div>
    </footer>
  );
}
