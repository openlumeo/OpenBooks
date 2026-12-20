"use client";

/**
 * Scene: frame for inline-SVG ledger illustrations (Interfaze "iz-scene").
 * Hairline frame on white, edge-to-edge on mobile. It drives two attributes:
 *
 *   data-armed    set the first time the scene is ≥25% in view; stays set.
 *   data-playing  set only while the scene is ≥25% in view.
 *
 * Neither is ever set under prefers-reduced-motion, and nothing is set without
 * JS, so children render their static final state by default. While the scene
 * is off screen site.css pauses every animation inside it.
 *
 * Authoring contract (in your own CSS module):
 *   .row { opacity: 1; }                                     // final state by default
 *   [data-armed] .row { animation: rise 450ms var(--site-ease) both; animation-delay: var(--d); }
 *   @keyframes rise { from { opacity: 0; transform: translateY(6px); } }
 *
 *   <Scene label="A statement's rows tie out one by one to the closing balance.">
 *     <svg viewBox="0 0 672 300" ...>...</svg>
 *   </Scene>
 *
 * label     accessible description; the frame becomes role="img" and the SVG
 *           children are hidden from AT. Omit it only if the children carry
 *           their own accessible text.
 * caption   optional visible caption under the frame (e.g. "Synthetic data").
 * padding   "default" | "none".
 * flush     keep the hairline frame on mobile too (default false: edge-to-edge
 *           below 48rem, like Interfaze).
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./scene.module.css";

export type SceneProps = {
  children: ReactNode;
  label?: string;
  caption?: ReactNode;
  padding?: "default" | "none";
  flush?: boolean;
  className?: string;
};

const REDUCED = "(prefers-reduced-motion: reduce)";

export function Scene({ children, label, caption, padding = "default", flush = false, className }: SceneProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [armed, setArmed] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const media = window.matchMedia(REDUCED);
    let observer: IntersectionObserver | null = null;

    const start = () => {
      observer?.disconnect();
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          const visible = entry.isIntersecting && entry.intersectionRatio >= 0.25;
          setPlaying(visible);
          if (visible) setArmed(true);
        },
        { threshold: [0, 0.25] },
      );
      observer.observe(node);
    };

    const stop = () => {
      observer?.disconnect();
      observer = null;
      setPlaying(false);
      setArmed(false);
    };

    const sync = () => (media.matches ? stop() : start());
    sync();
    media.addEventListener("change", sync);
    return () => {
      media.removeEventListener("change", sync);
      observer?.disconnect();
    };
  }, []);

  return (
    <figure
      className={[styles.scene, flush ? styles.flush : "", className].filter(Boolean).join(" ")}
      data-scene=""
      data-armed={armed ? "" : undefined}
      data-playing={playing ? "" : undefined}
    >
      <div
        ref={ref}
        className={[styles.frame, padding === "none" ? styles.bare : ""].filter(Boolean).join(" ")}
        role={label ? "img" : undefined}
        aria-label={label}
      >
        {children}
      </div>
      {caption ? <figcaption className={styles.caption}>{caption}</figcaption> : null}
    </figure>
  );
}
