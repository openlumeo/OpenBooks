/**
 * Accordion: FAQ list on native <details>/<summary>. Works without JS, keeps
 * find-in-page, and opens smoothly where `::details-content` + `interpolate-size`
 * are supported. Plus icon turns into a minus when open.
 *
 *   <Accordion items={[
 *     { id: "refusal", question: "What happens when a statement does not add up?",
 *       answer: <p>The file is refused with BALANCE_MISMATCH and the row is named.</p> },
 *   ]} />
 *
 * items[].id      optional stable id (used as the <details> id for deep links).
 * items[].answer  ReactNode; plain strings are wrapped in a <p>.
 * exclusive       only one item open at a time (native `name` grouping). Default false.
 * defaultOpen     id of an item to render open.
 * headingLevel    null (default: the question is plain summary text, safest for screen
 *                 readers) or 3 / 4 to wrap each question in a heading for the outline.
 */
import { useId, type ReactNode } from "react";
import styles from "./accordion.module.css";

export type AccordionItem = {
  id?: string;
  question: ReactNode;
  answer: ReactNode;
};

export type AccordionProps = {
  items: AccordionItem[];
  exclusive?: boolean;
  defaultOpen?: string;
  headingLevel?: 3 | 4 | null;
  className?: string;
};

export function Accordion({ items, exclusive = false, defaultOpen, headingLevel = null, className }: AccordionProps) {
  const group = useId();
  const Heading = headingLevel === 4 ? "h4" : "h3";
  return (
    <div className={[styles.list, className].filter(Boolean).join(" ")}>
      {items.map((item, index) => {
        const question = <span className={styles.question}>{item.question}</span>;
        return (
          <details
            key={item.id ?? index}
            id={item.id}
            name={exclusive ? group : undefined}
            open={defaultOpen !== undefined && item.id === defaultOpen ? true : undefined}
            className={styles.item}
          >
            <summary className={styles.summary}>
              {headingLevel === null ? question : <Heading className={styles.heading}>{question}</Heading>}
              <span className={styles.icon} aria-hidden="true" />
            </summary>
            <div className={styles.answer}>
              {typeof item.answer === "string" ? <p>{item.answer}</p> : item.answer}
            </div>
          </details>
        );
      })}
    </div>
  );
}
