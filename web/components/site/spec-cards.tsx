/**
 * Spec cards: Interfaze's "Models" / "Deployment" grid. Hairline-framed white
 * panels, 1 column on mobile and 1 or 2 columns from 48rem.
 *
 *   <SpecCards columns={2} cards={[
 *     {
 *       title: "Workspace",
 *       description: "Drop a statement, review the checks, export when it ties.",
 *       figure: "0",
 *       figureUnit: "installs",
 *       figureLabel: "Setup",
 *       rows: [
 *         { key: "Runs on", value: "Browser", mono: false },
 *         { key: "Output", value: "JSON + CSV" },
 *       ],
 *       link: { href: "/app", label: "Open workspace" },
 *     },
 *   ]} />
 *
 * card.title        H3 (headingLevel 3 by default; pass headingLevel={4} under an H3).
 * card.badge        optional short tag beside the title (text, e.g. "Local").
 * card.figure       optional big Geist Mono figure; figureUnit is a small suffix,
 *                   figureLabel a small label above it.
 * card.description  one short line.
 * card.rows         KVList rows (mono values).
 * card.link         optional; when present the whole card is clickable
 *                   (stretched link) and the label shows as a text link.
 */
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { KVList, type KVRow } from "./kv-list";
import { SmartLink, type SiteLinkSpec } from "./smart-link";
import styles from "./spec-cards.module.css";

export type SpecCard = {
  title: ReactNode;
  badge?: ReactNode;
  figure?: ReactNode;
  figureUnit?: ReactNode;
  figureLabel?: ReactNode;
  description?: ReactNode;
  rows?: KVRow[];
  link?: SiteLinkSpec;
  /** React key; defaults to the index. */
  key?: string;
};

export type SpecCardsProps = {
  cards: SpecCard[];
  columns?: 1 | 2;
  headingLevel?: 3 | 4;
  className?: string;
};

export function SpecCards({ cards, columns = 2, headingLevel = 3, className }: SpecCardsProps) {
  const Heading = headingLevel === 4 ? "h4" : "h3";
  return (
    <ul className={[styles.grid, columns === 2 ? styles.two : "", className].filter(Boolean).join(" ")}>
      {cards.map((card, index) => (
        <li key={card.key ?? index} className={[styles.card, card.link ? styles.linked : ""].filter(Boolean).join(" ")}>
          <div className={styles.head}>
            <Heading className={styles.title}>{card.title}</Heading>
            {card.badge ? <span className={styles.badge}>{card.badge}</span> : null}
          </div>
          {card.description ? <p className={styles.description}>{card.description}</p> : null}
          {card.figure !== undefined ? (
            <div className={styles.figureBlock}>
              {card.figureLabel ? <span className={styles.figureLabel}>{card.figureLabel}</span> : null}
              <span className={styles.figure}>
                <span className="site-mono">{card.figure}</span>
                {card.figureUnit ? <span className={styles.figureUnit}>{card.figureUnit}</span> : null}
              </span>
            </div>
          ) : null}
          {card.rows && card.rows.length > 0 ? <KVList rows={card.rows} className={styles.rows} /> : null}
          {card.link ? (
            <SmartLink href={card.link.href} className={styles.link}>
              <span className={styles.linkLabel}>{card.link.label}</span>
              <ArrowRight className={styles.linkArrow} aria-hidden="true" strokeWidth={1.75} />
            </SmartLink>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
