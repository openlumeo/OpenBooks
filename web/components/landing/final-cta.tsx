import Link from "next/link";
import { FirmCall } from "./firm-call";
import { Reveal } from "@/components/motion/reveal";
import styles from "./final-cta.module.css";

export function FinalCta() {
  return (
    <section id="start" aria-labelledby="start-heading" className={styles.band}>
      <Reveal as="div" y={14} stagger={0.1} className={styles.inner}>
        <div aria-hidden="true" className={styles.mark}><span>lumeo</span></div>
        <h2 id="start-heading" data-reveal-child className={`t-display t-h2 ${styles.heading}`}>
          Ready to get started?
        </h2>
        <p data-reveal-child className={`t-lede ${styles.lede}`}>
          Bring a statement to the call. We’ll walk through how to trace a number, check a total and investigate a mismatch.
        </p>
        <div data-reveal-child className={styles.actions}>
          <FirmCall className={`btn btn-hero-primary ${styles.action}`} />
        </div>
        <nav data-reveal-child aria-label="Developer documentation" className={styles.docs}>
          <Link href="/docs/http-api">HTTP API</Link>
          <Link href="/docs/mcp">MCP</Link>
          <Link href="/docs/node">Node.js</Link>
        </nav>
      </Reveal>
    </section>
  );
}
