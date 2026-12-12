import type { ReactNode } from "react";
import Link from "next/link";
import { Section } from "./section";
import styles from "./faq.module.css";

const ITEMS: readonly { question: string; answer: ReactNode }[] = [
  {
    question: "Do I need an account to try it?",
    answer: "No. The playground runs without signing in. Files over 4 MB need you to sign in.",
  },
  {
    question: "What happens when a file does not tie out?",
    answer: "You get a typed refusal, such as BALANCE_MISMATCH, with the reason. No data is released.",
  },
  {
    question: "Which files can I use?",
    answer: "CSV, OFX, QFX, MT940, camt.053 XML, PDF, scans and Excel. Word files are not supported yet.",
  },
  {
    question: "Can I run it myself?",
    answer: "Yes. Use the npm package, the Python package or the self-hosted HTTP API.",
  },
  {
    question: "Is there an MCP server?",
    answer: "Yes. Run openbooks-mcp with npx and add it to Claude Code, Codex or any MCP client.",
  },
  {
    question: "Where do my files go?",
    answer: (
      <>
        <Link href="/docs/data-handling" className="lp-link">
          Data handling
        </Link>{" "}
        explains what is kept and for how long.
      </>
    ),
  },
  {
    question: "Can you deploy Open Books for our firm?",
    answer: "Yes. Lumeo engineers work with your team to understand your files and review process, then deploy Open Books in your VPC or on your own servers.",
  },
];

export function Faq() {
  return (
    <Section id="faq" heading="Questions, answered.">
      <div className={styles.list}>
        {ITEMS.map((item) => (
          <details key={item.question} className={styles.item}>
            <summary className={styles.q}>{item.question}</summary>
            <p className={`t-body ${styles.a}`}>{item.answer}</p>
          </details>
        ))}
      </div>
    </Section>
  );
}
