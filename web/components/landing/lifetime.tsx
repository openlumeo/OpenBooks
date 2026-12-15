import { FirmCall } from "./firm-call";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Section } from "./section";
import styles from "./lifetime.module.css";

const offer = process.env.NEXT_PUBLIC_LIFETIME_ENABLED === "true"
  ? { title: "Lifetime access", body: "Get ongoing workspace access with a single payment." }
  : { title: "Individual workspace", body: "Start with a statement. Review transactions, check totals and trace each amount back to the file." };

export function Lifetime() {
  return (
    <Section id="lifetime" heading="For individuals and accounting firms.">
      <div className={styles.grid}>
        <article className={`lp-glass lp-glass--dense ${styles.card}`}>
          <div className={styles.top}>
            <span className="t-mono">{offer.title}</span>
          </div>
          <p className="t-body">{offer.body}</p>
          <Link href="/get-started" className="btn btn-hero-primary">
            Get started
            <ArrowRight className="btn-arrow" aria-hidden="true" size={16} />
          </Link>
        </article>
        <article className={`lp-glass ${styles.card}`}>
          <span className="t-mono">CA and CPA firms</span>
          <h3 className="t-card-title">Deploy Open Books for your firm.</h3>
          <p className="t-body-sm">On a call, we’ll map how your team receives statements, reconciles accounts and reviews exceptions. Our engineers will tailor the setup and deploy it in your VPC or on your own servers.</p>
          <FirmCall />
        </article>
      </div>
    </Section>
  );
}
