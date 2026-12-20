import { Section, SpecCards } from "@/components/site";
import { outcomes } from "@/lib/claims";
import styles from "./details.module.css";

export function OutcomesSection() {
  return (
    <Section id="outcomes" title="Two outcomes, one JSON contract"
      intro="Every run ends in one openbooks.v1 document, released with its proof or refused with a code. Your importer handles one schema."
      link={{ href: "/docs/output-contract", label: "Output contract" }}>
      <SpecCards cards={outcomes.map(({ metrics, ...card }) => ({
        ...card,
        badge: <code>{card.badge}</code>,
        figure: <span className={styles.metrics}>{metrics.map(([value, label]) => (
          <span key={label}>{value}<small>{label}</small></span>
        ))}</span>,
      }))} />
    </Section>
  );
}
