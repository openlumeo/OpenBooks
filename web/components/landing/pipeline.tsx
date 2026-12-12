import { Section } from "./section";
import styles from "./pipeline.module.css";

const STEPS = ["Extract", "Classify", "Split", "Parse"];

export function Pipeline() {
  return (
    <Section
      id="pipeline"
      heading="One workflow for PDFs and spreadsheets."
      aside={<a className="lp-link" href="/docs/engine-api">Read the API guide →</a>}
    >
      <p className="t-lede">
        Check the balance before exporting your records.
      </p>
      <figure className={`lp-glass ${styles.figure}`}>
        <div className={styles.diagram}>
          <div className={styles.column}>
            <p className={styles.label}>INPUT FILES</p>
            <div className={styles.file}>
              <span className={styles.fileMark}>PDF</span>
              <span>Financial statement</span>
            </div>
            <div className={styles.file}>
              <span className={`${styles.fileMark} ${styles.csv}`}>CSV</span>
              <span>Transaction export</span>
            </div>
          </div>
          <div className={styles.inbound} aria-hidden="true"><span className={styles.pulse} /></div>
          <div className={styles.engine}>
            <div className={styles.engineTop}><span className={styles.status} /> OPEN BOOKS</div>
            <div className={styles.steps}>
              {STEPS.map((step, i) => <div className={styles.step} key={step}><span>0{i + 1}</span>{step}</div>)}
            </div>
            <div className={styles.engineFoot}>BALANCE CHECK <span>VERIFIED</span></div>
          </div>
          <div className={styles.branch} aria-hidden="true">
            <span className={`${styles.branchLine} ${styles.branchTop}`} />
            <span className={`${styles.branchLine} ${styles.branchBottom}`} />
            <i className={`${styles.pulse} ${styles.pulseTop}`} />
            <i className={`${styles.pulse} ${styles.pulseBottom}`} />
          </div>
          <div className={styles.outputs}>
            <div className={`${styles.output} ${styles.primary}`}>
              <p className={styles.label}>STRUCTURED OUTPUT</p>
              <strong>Ready to use</strong>
              <span className={styles.json}>{'{'}&nbsp; "date": …, "amount": …&nbsp; {'}'}</span>
              <span className={styles.outputTag}>JSON</span>
            </div>
            <div className={styles.output}>
              <p className={styles.label}>DIRECT EXPORT · IN DEVELOPMENT</p>
              <strong>Tally and SAP</strong>
              <span className={styles.outputNote}>Accounting and ERP integrations</span>
            </div>
          </div>
        </div>
        <div className={styles.manual}>
          <div className={styles.manualHead}><span className={styles.manualDot} /> MANUAL WORKFLOW</div>
          <div className={styles.manualSteps}>
            {["Copy rows", "Normalize", "Sum", "Review"].map((step, i) => (
              <div className={styles.manualStep} key={step}><span>{step}</span>{i < 3 && <b aria-hidden="true">→</b>}</div>
            ))}
          </div>
        </div>
        <figcaption className="sr-only">
          Financial statement PDFs and CSVs enter Open Books, which extracts, classifies, splits, and parses the data into JSON or a reviewable result. A manual workflow copies rows, normalizes them, sums them, and reviews the result.
        </figcaption>
      </figure>
    </Section>
  );
}
