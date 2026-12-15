import Link from "next/link";
import { ArrowDown } from "lucide-react";
import { ParseLoop } from "./parse-loop";
import styles from "./hero.module.css";
import { FirmCall } from "./firm-call";

export function Hero() {
  return (
    <section id="hero" aria-labelledby="hero-heading" className={styles.hero}>
      <div data-hero-lead className={styles.lead}>
        <div className={styles.leadIn}>
          <h1 id="hero-heading" className={`t-display t-h1 ${styles.title}`}>
            Turn your <span className={styles.accent}>financial statements</span>{" "}
            <span className={styles.outcome}>into <span className={styles.accent}>verifiable data.</span></span>
          </h1>
          <p className={styles.description}>
            A number can be read correctly and still land in the wrong column. Open Books links values to their source and checks the arithmetic before you export.
          </p>
          <div className={styles.actions}>
            <Link href="#playground" className={`btn btn-hero-primary ${styles.action}`}>
              Try a sample statement <ArrowDown aria-hidden="true" size={16} strokeWidth={1.75} />
            </Link>
            <FirmCall className={`btn btn-secondary-landing ${styles.action}`} />
          </div>
        </div>
      </div>
    </section>
  );
}

export function Workflow() {
  return (
    <section id="how-it-works" className={styles.workflow} aria-labelledby="workflow-heading">
      <h2 id="workflow-heading" className={styles.workflowTitle}>
        Trace a number back to the statement.
      </h2>
      <ParseLoop />
    </section>
  );
}
