import { ArrowRight, Calculator } from "lucide-react";
import { Section, SmartLink } from "@/components/site";
import { intro } from "./claims";
import styles from "./intro.module.css";

export function Announcement() {
  return (
    <Section as="aside" id="announcement" spacing="none">
      <SmartLink href="/bank-statement-calculator" className={styles.notice}>
        <Calculator aria-hidden size={18} />
        <span><strong>{intro.calculator}</strong>{intro.equation}</span>
        <ArrowRight aria-hidden size={18} />
      </SmartLink>
    </Section>
  );
}
