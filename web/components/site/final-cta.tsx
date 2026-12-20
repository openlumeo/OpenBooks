/**
 * FinalCta: centred two-tone closing call to action at the wide (64rem) width,
 * with one short note and up to two buttons (primary + secondary).
 *
 *   <FinalCta
 *     lead="Check your next statement before you file it."
 *     rest="Every row tied, or the reason it was refused."
 *     note="Runs on a sample. No sign-up."
 *     primary={{ href: "/#demo", label: "Try a sample statement" }}
 *     secondary={{ href: "/app", label: "Open workspace" }}
 *   />
 *
 * id defaults to "get-started"; the section is labelled by its H2.
 */
import type { ReactNode } from "react";
import { ButtonLink } from "./button";
import type { SiteLinkSpec } from "./smart-link";
import { TwoTone } from "./two-tone";
import styles from "./final-cta.module.css";

export type FinalCtaProps = {
  lead: ReactNode;
  rest?: ReactNode;
  note?: ReactNode;
  primary: SiteLinkSpec;
  secondary?: SiteLinkSpec;
  id?: string;
  className?: string;
};

export function FinalCta({ lead, rest, note, primary, secondary, id = "get-started", className }: FinalCtaProps) {
  const titleId = `${id}-title`;
  return (
    <section id={id} aria-labelledby={titleId} className={[styles.cta, className].filter(Boolean).join(" ")}>
      <div className={`site-wide ${styles.inner}`}>
        <TwoTone as="h2" id={titleId} lead={lead} rest={rest} />
        {note ? <p className={styles.note}>{note}</p> : null}
        <div className={styles.actions}>
          <ButtonLink href={primary.href} arrow>
            {primary.label}
          </ButtonLink>
          {secondary ? (
            <ButtonLink href={secondary.href} variant="secondary">
              {secondary.label}
            </ButtonLink>
          ) : null}
        </div>
      </div>
    </section>
  );
}
