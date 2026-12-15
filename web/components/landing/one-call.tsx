import Link from "next/link";
import { Section } from "./section";
import sectionStyles from "./section.module.css";
import styles from "./one-call.module.css";

const steps = ["OCR", "Table parser", "Prompt chain", "Balance script", "Review queue"];

const outputs = ["Released JSON / openbooks.v1", "Evidence / page, row, raw text", "Assertions / passed, or a typed refusal"];

export function OneCall() {
  return (
    <Section
      id="one-call"
      eyebrow="Workflow"
      aside={<Link href="/docs/quickstart">Get started →</Link>}
      heading="One call, not a pipeline you maintain."
    >
      <p className={`t-lede ${sectionStyles.lede}`}>
        Files in, verified JSON back. No OCR tool, table parser, prompt chain or balance script to wire together.
      </p>
      <div className={`lp-reveal ${styles.grid}`}>
        <figure className={`lp-glass ${styles.panel}`}>
          <figcaption className="t-mono">Your own pipeline</figcaption>
          <ol className={styles.steps}>
            {steps.map((step, index) => (
              <li key={step}>
                <span>{step}</span>
                <span className="t-mono">{`step ${index + 1} of 5`}</span>
              </li>
            ))}
          </ol>
        </figure>
        <figure className={`lp-glass ${styles.panel} ${styles.ob}`}>
          <figcaption className="t-mono">
            Open Books <span className={styles.badge}>1 call</span>
          </figcaption>
          <ul className={styles.outs}>
            {outputs.map((output) => {
              const [left, right] = output.split(" / ");
              return (
                <li key={output}>
                  <span>{left}</span>
                  <span className="t-mono">{right}</span>
                </li>
              );
            })}
          </ul>
          <span className={styles.scan} aria-hidden="true" />
        </figure>
      </div>
    </Section>
  );
}
