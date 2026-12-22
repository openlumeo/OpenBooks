import type { ReactNode } from "react";
import { Scene } from "@/components/site";
import styles from "./drawing.module.css";

/** Render both compositions on the server. Scene provides their single accessible name. */
export function Drawing({ label, height, compactHeight, children }: {
  label: string;
  height: number;
  compactHeight: number;
  children: (compact: boolean) => ReactNode;
}) {
  return (
    <Scene label={label}>
      <div className={styles.canvas} aria-hidden="true">
        <svg viewBox={`0 0 672 ${height}`} className={styles.wide}>{children(false)}</svg>
        <svg viewBox={`0 0 344 ${compactHeight}`} className={styles.compact}>{children(true)}</svg>
      </div>
    </Scene>
  );
}

export function Reveal({ delay, children }: { delay: number; children: ReactNode }) {
  return <g className={styles.reveal} style={{ animationDelay: `${delay}ms` }}>{children}</g>;
}

export function Tick({ x, y, failed = false }: { x: number; y: number; failed?: boolean }) {
  return (
    <path transform={`translate(${x} ${y})`} fill="none" stroke={failed ? "var(--refusal)" : "var(--accent)"}
      strokeWidth="1.7" d={failed ? "M-4 -4L4 4M4 -4L-4 4" : "M-5 0l3 3 7-7"} />
  );
}

export function Arrow({ x, y, length, down = false }: { x: number; y: number; length: number; down?: boolean }) {
  return (
    <path transform={`translate(${x} ${y}) rotate(${down ? 90 : 0})`} fill="none" stroke="var(--text-muted)"
      d={`M0 0h${length}m-4 -4l4 4-4 4`} />
  );
}
