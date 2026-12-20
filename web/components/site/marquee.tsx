/**
 * Marquee: horizontally scrolling strip of text/icon items with faded edges
 * (Interfaze "Trusted by" strip, used here for formats / banks / runtimes).
 * Pure CSS: pauses on hover and keyboard focus; under prefers-reduced-motion
 * it stops and the items wrap into a static centred list. The visible list is
 * read once by assistive tech; the loop duplicate is aria-hidden.
 *
 *   <Marquee
 *     label="Formats Open Books reads"
 *     items={[
 *       { key: "pdf", label: "PDF statements", icon: <FileText aria-hidden /> },
 *       { key: "camt", label: "CAMT.053", mono: true },
 *       { key: "mt940", label: "MT940", mono: true },
 *     ]}
 *   />
 *
 * items[].mono   render the label in Geist Mono (format names, codes). Default false.
 * duration       seconds per loop (default scales with item count, ~3.2s per item, min 24s).
 * gap            CSS length between items (default "3rem").
 * repeat         repeat the item list N times per loop half (default 1). Raise it when the
 *                items are narrower than the strip, so the loop never shows an empty gap.
 * Width: place it inside a `site-wide` container (or Section width="wide").
 */
import type { CSSProperties, ReactNode } from "react";
import styles from "./marquee.module.css";

export type MarqueeItem = {
  key: string;
  label: ReactNode;
  icon?: ReactNode;
  mono?: boolean;
};

export type MarqueeProps = {
  items: MarqueeItem[];
  label: string;
  duration?: number;
  gap?: string;
  repeat?: number;
  className?: string;
};

function Items({ items, hidden, repeat }: { items: MarqueeItem[]; hidden?: boolean; repeat: number }) {
  const list = Array.from({ length: repeat }, (_, round) => items.map((item) => ({ item, round }))).flat();
  return (
    <ul className={styles.group} aria-hidden={hidden ? true : undefined}>
      {list.map(({ item, round }) => (
        <li
          key={`${item.key}-${round}`}
          aria-hidden={!hidden && round > 0 ? true : undefined}
          className={[styles.item, item.mono ? "site-mono" : ""].filter(Boolean).join(" ")}
        >
          {item.icon ? <span className={styles.icon} aria-hidden="true">{item.icon}</span> : null}
          <span>{item.label}</span>
        </li>
      ))}
    </ul>
  );
}

export function Marquee({ items, label, duration, gap = "3rem", repeat = 1, className }: MarqueeProps) {
  const rounds = Math.max(1, Math.floor(repeat));
  const seconds = duration ?? Math.max(24, items.length * rounds * 3.2);
  const style = { "--marquee-duration": `${seconds}s`, "--marquee-gap": gap } as CSSProperties;
  return (
    <div className={[styles.marquee, className].filter(Boolean).join(" ")} style={style} role="region" aria-label={label} tabIndex={0}>
      <div className={styles.track}>
        <Items items={items} repeat={rounds} />
        <Items items={items} repeat={rounds} hidden />
      </div>
    </div>
  );
}
