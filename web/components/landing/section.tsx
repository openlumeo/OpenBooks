import type { ReactNode } from "react";
import styles from "./section.module.css";

export type SectionProps = {
  id?: string;
  heading: ReactNode;
  children?: ReactNode;
  className?: string;
  eyebrow?: ReactNode;
  aside?: ReactNode;
};

export function Section({ id, heading, children, className, eyebrow, aside }: SectionProps) {
  const headingId = id ? `${id}-heading` : undefined;
  return (
    <section id={id} aria-labelledby={headingId} className={[styles.section, "lp-ledger-rule", className].filter(Boolean).join(" ")}>
      <div className={styles.container}>
        {eyebrow ? (
          <p className={`eyebrow ${styles.eyebrow}`}>
            <span className="eyebrow-dot" aria-hidden="true" />
            {eyebrow}
          </p>
        ) : null}
        <div className={styles.head}>
          <h2 id={headingId} className={`t-display t-h2 ${styles.heading}`}>{heading}</h2>
          {aside ? <div className={`t-mono ${styles.aside}`}>{aside}</div> : null}
        </div>
        {children ? <div className={styles.body}>{children}</div> : null}
      </div>
    </section>
  );
}
