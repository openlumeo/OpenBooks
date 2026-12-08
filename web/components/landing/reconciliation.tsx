import type { ReactNode } from "react";
import styles from "./reconciliation.module.css";

export type ReconPanelProps = {
  title: ReactNode;
  live?: boolean;
  children?: ReactNode;
  className?: string;
};

export function ReconPanel({ title, live = false, children, className }: ReconPanelProps) {
  return (
    <div className={[styles.panel, className].filter(Boolean).join(" ")}>
      <div className={styles.head}>
        <span className={styles.title}>{title}</span>
        {live ? <span aria-hidden="true" className={styles.live} /> : null}
      </div>
      <div className={styles.body}>{children}</div>
    </div>
  );
}
