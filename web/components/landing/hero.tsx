import Link from "next/link";
import { ArrowDown } from "lucide-react";
import { ParseLoop } from "./parse-loop";
import styles from "./hero.module.css";

export function Hero() {
  return (
    <section id="hero" aria-labelledby="hero-heading" className={styles.hero}>
      <div data-hero-lead className={styles.lead}>
        <div className={styles.leadIn}>
          <h1 id="hero-heading" className={`t-display t-h1 ${styles.title}`}>
            Review bank statements <span className={styles.outcome}>without retyping rows.</span>
          </h1>
          <p className={styles.description}>
            Before month-end close, give your CA firm a checked set of transactions. Open Books reads client statements, flags balance mismatches and links amounts to the original page or row.
          </p>
          <Link href="#playground" className={`btn btn-hero-primary ${styles.action}`}>
            Try a sample statement
            <ArrowDown aria-hidden="true" size={16} strokeWidth={1.75} />
          </Link>
        </div>
      </div>
    </section>
  );
}

export function Workflow() {
  return (
    <section className={styles.workflow} aria-labelledby="workflow-heading">
      <h2 id="workflow-heading" className={styles.workflowTitle}>
        Every extracted amount stays tied to its source.
      </h2>
      <ParseLoop />
    </section>
  );
}
