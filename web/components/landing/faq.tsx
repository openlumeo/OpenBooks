import { questions } from "@/lib/statement-questions";
import { StructuredData } from "@/components/structured-data";
import Link from "next/link";
import { Section } from "./section";
import styles from "./faq.module.css";

export function Faq() {
  return (
    <Section id="faq" heading="Questions about document processing">
      <div className={styles.list}>
        <StructuredData data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: questions.map(({ question, answer }) => ({
            "@type": "Question",
            name: question,
            acceptedAnswer: { "@type": "Answer", text: answer },
          })),
        }} />
        {questions.map((item) => (
          <details key={item.question} className={styles.item}>
            <summary className={styles.q}>{item.question}</summary>
            <p className={`t-body ${styles.a}`}>{item.answer}
              {item.href && <> <Link className="lp-link" href={item.href}>Read the {item.href.split("/").pop()?.replaceAll("-", " ")} guide</Link></>}
            </p>
          </details>
        ))}
      </div>
    </Section>
  );
}
