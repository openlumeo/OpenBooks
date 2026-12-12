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
          Built for CA and CPA teams. Walk us through your review process and we’ll plan deployment in your VPC or on your own servers.
        </p>
        <div data-reveal-child className={styles.actions}>
          <FirmCall className={`btn btn-hero-primary ${styles.action}`} />
        </div>
      </Reveal>
    </section>
  );
}
