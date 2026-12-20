import { Section } from "@/components/site";
import { properties } from "./claims";
import styles from "./intro.module.css";

export function PropertyGrid() {
  return (
    <Section id="properties" as="div">
      <ul aria-label="How Open Books handles your files" className={styles.grid}>
        {properties.map(([label, description]) => (
          <li key={label}><strong className="site-mono">{label}</strong>{description}</li>
        ))}
      </ul>
    </Section>
  );
}
