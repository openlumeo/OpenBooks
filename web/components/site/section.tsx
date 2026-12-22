/**
 * Section: the Interfaze section pattern (header + one visual block), minus the
 * eyebrow (eyebrows are banned). Every homepage/subpage section uses this.
 *
 *   <Section
 *     id="checks"
 *     title="What gets checked before a file is released"
 *     intro="Opening plus credits minus debits must equal closing, row by row."
 *     link={{ href: "/docs/how-verification-works", label: "How verification works" }}
 *   >
 *     <SpecCards cards={...} />
 *   </Section>
 *
 *   <Section id="demo" title="..." width="wide">...</Section>   // body widens to 64rem
 *
 * Props
 *   id       anchor id; the H2 gets `${id}-title` and the section is labelled by it.
 *   title    the H2 (ReactNode; keep it a short sentence). Omit for a header-less block.
 *   intro    one-line muted intro under the H2.
 *   link     optional text link, right-aligned on the H2 baseline ≥48rem, stacked below on mobile.
 *   width    "col" (48rem, default) | "wide" (64rem). The header always stays in the 48rem column.
 *   as       "section" (default) | "div" | "article" | "aside".
 *   spacing  "default" (3rem / 5rem above) | "none" (no top spacing, e.g. first block on a page).
 *
 * SectionHeader is exported alone for places that need the header without the wrapper:
 *   <SectionHeader title="FAQs" link={{ href: "/docs/troubleshooting", label: "All questions" }} />
 */
import type { ReactNode } from "react";
import { ButtonLink } from "./button";
import type { SiteLinkSpec } from "./smart-link";
import styles from "./section.module.css";

export type SectionHeaderProps = {
  title: ReactNode;
  intro?: ReactNode;
  link?: SiteLinkSpec;
  /** id placed on the heading element so a wrapper can use aria-labelledby. */
  titleId?: string;
  headingLevel?: 2 | 3;
  className?: string;
};

export function SectionHeader({ title, intro, link, titleId, headingLevel = 2, className }: SectionHeaderProps) {
  const Heading = headingLevel === 3 ? "h3" : "h2";
  return (
    <header className={[styles.header, className].filter(Boolean).join(" ")}>
      <Heading id={titleId} className={`site-h2 ${styles.title}`}>
        {title}
      </Heading>
      {intro ? <p className={styles.intro}>{intro}</p> : null}
      {link ? (
        <div className={styles.link}>
          <ButtonLink href={link.href} variant="text">
            {link.label}
          </ButtonLink>
        </div>
      ) : null}
    </header>
  );
}

export type SectionProps = {
  id?: string;
  title?: ReactNode;
  intro?: ReactNode;
  link?: SiteLinkSpec;
  width?: "col" | "wide";
  as?: "section" | "div" | "article" | "aside";
  spacing?: "default" | "none";
  className?: string;
  children?: ReactNode;
};

export function Section({
  id,
  title,
  intro,
  link,
  width = "col",
  as: Tag = "section",
  spacing = "default",
  className,
  children,
}: SectionProps) {
  const titleId = id && title ? `${id}-title` : undefined;
  return (
    <Tag
      id={id}
      aria-labelledby={titleId}
      className={[styles.section, spacing === "none" ? styles.flush : "", className].filter(Boolean).join(" ")}
    >
      {title ? (
        <div className="site-col">
          <SectionHeader title={title} intro={intro} link={link} titleId={titleId} />
        </div>
      ) : null}
      {children ? <div className={`${width === "wide" ? "site-wide" : "site-col"} ${styles.body}`}>{children}</div> : null}
    </Tag>
  );
}
