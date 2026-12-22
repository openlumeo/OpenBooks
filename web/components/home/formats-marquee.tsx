import { Marquee, Section } from "@/components/site";
import { intro, layouts } from "./claims";
import styles from "./intro.module.css";

export function FormatsMarquee() {
  return (
    <Section id="formats" as="div" width="wide" spacing="none" className={styles.formats}>
      <p>{intro.layouts}</p>
      <Marquee label="Supported layouts" duration={28.6} items={layouts.map(([label, id]) => ({
        key: label, mono: true, label: <span title={id}>{label}</span>,
      }))} />
    </Section>
  );
}
