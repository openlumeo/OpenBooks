"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Timeline } from "animejs";
import styles from "./finance-scanner.module.css";

export function FinanceScanner() {
  const root = useRef<HTMLDivElement>(null);
  const timeline = useRef<Timeline | null>(null);
  const inView = useRef(false);
  const played = useRef(false);
  const [ready, setReady] = useState(false);
  const [canReplay, setCanReplay] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const replay = useCallback(() => {
    if (reducedMotion || !inView.current || !timeline.current) return;
    setReady(false);
    timeline.current?.restart();
  }, [reducedMotion]);

  useEffect(() => {
    const host = root.current;
    if (!host) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let disposed = false;
    let loading = false;
    const startOnce = async () => {
      if (loading || played.current || motion.matches) return;
      loading = true;
      try {
        const { createTimeline } = await import("animejs");
        if (disposed || !root.current) return;
        const line = root.current.querySelector<SVGLineElement>("[data-scan-line]");
        const sourceMark = root.current.querySelector<SVGPathElement>("[data-source-cell]");
        const outputMark = root.current.querySelector<SVGPathElement>("[data-output-cell]");
        const lamp = root.current.querySelector<SVGCircleElement>("[data-mismatch-lamp]");
        if (!line || !sourceMark || !outputMark || !lamp) return;
        const animation = createTimeline({
          autoplay: false,
          defaults: { ease: "inOutSine" },
          onComplete: () => setReady(true),
        });
        animation
          .set(line, { translateY: 0 })
          .set(sourceMark, { opacity: 0.25 })
          .set(outputMark, { opacity: 0.25 })
          .set(lamp, { opacity: 0.25 })
          .add(line, { translateY: 54, duration: 1500 })
          .add(sourceMark, { opacity: 1, duration: 360 }, "-=100")
          .add(outputMark, { opacity: 1, duration: 420 })
          .add(lamp, { opacity: 1, duration: 260 });
        timeline.current = animation;
        setCanReplay(true);
        played.current = true;
        if (inView.current && !motion.matches) animation.play();
      } catch {
        setReady(true);
      } finally {
        loading = false;
      }
    };
    const syncMotion = () => {
      setReducedMotion(motion.matches);
      if (motion.matches) {
        timeline.current?.pause();
        setReady(true);
      } else if (inView.current && timeline.current && !timeline.current.completed) {
        timeline.current.resume();
      }
    };
    syncMotion();
    motion.addEventListener("change", syncMotion);
    const observer = new IntersectionObserver(([entry]) => {
      inView.current = Boolean(entry?.isIntersecting);
      if (!entry?.isIntersecting) {
        timeline.current?.pause();
        return;
      }
      if (motion.matches) {
        setReady(true);
        return;
      }
      if (timeline.current) {
        if (!timeline.current.completed) timeline.current.resume();
        return;
      }
      void startOnce();
    }, { threshold: 0.2 });
    observer.observe(host);
    return () => {
      observer.disconnect();
      disposed = true;
      motion.removeEventListener("change", syncMotion);
      timeline.current?.cancel();
      timeline.current = null;
    };
  }, []);

  return (
    <div className={styles.figure} ref={root} data-ready={ready} data-reduced={reducedMotion}>
      <svg className={styles.scanner} viewBox="0 0 440 256" role="img" aria-labelledby="scanner-title scanner-desc">
        <title id="scanner-title">Isometric financial document scanner</title>
        <desc id="scanner-desc">A paper statement passes under a scan head. Its source debit of 120 is traced to an extracted credit of 120, shown by the amber mismatch lamp.</desc>
        <defs>
          <linearGradient id="scannerTop" x1="92" y1="85" x2="350" y2="166" gradientUnits="userSpaceOnUse"><stop stopColor="currentColor" stopOpacity=".07"/><stop offset="1" stopColor="currentColor" stopOpacity=".015"/></linearGradient>
          <linearGradient id="scannerPaper" x1="170" y1="40" x2="260" y2="164" gradientUnits="userSpaceOnUse"><stop stopColor="var(--surface)" /><stop offset="1" stopColor="var(--mint-soft)" stopOpacity=".58"/></linearGradient>
          <filter id="scannerShadow" x="35" y="72" width="376" height="174" colorInterpolationFilters="sRGB" filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="6"/></filter>
        </defs>

        {/* Feet, lower chassis and the two cast side shells. */}
        <path className={styles.shadow} d="m65 174 163-73 149 48-164 82z"/>
        <path className={styles.footSide} d="m95 183 29 11v16l-29-11zM331 195l28-13v16l-28 13zM174 219l29 11v14l-29-11zM253 220l29-11v14l-29 11z"/>
        <path className={styles.foot} d="m95 183 29 11v7l-29-11zM331 195l28-13v7l-28 13zM174 219l29 11v7l-29-11zM253 220l29-11v7l-29 11z"/>
        <path className={styles.frontFace} d="m63 142 164 59v32L63 174z"/>
        <path className={styles.rightFace} d="m227 201 154-71v32l-154 71z"/>
        <path className={styles.topFace} d="m63 142 155-73 163 61-154 71z"/>
        <path className={styles.seam} d="m76 143 143 52 148-68M78 159v12M369 132v15"/>
        {/* Paper feed path and ruled statement: page, margin, columns, rows and source cell. */}
        <path className={styles.paper} d="m127 99 111-52 104 39-111 53z" fill="url(#scannerPaper)"/>
        <path className={styles.paperEdge} d="m127 99 104 40v8l-104-40zM231 139l111-53v8l-111 53z"/>
        <path className={styles.paperRule} d="m143 105 111-52m-91 60 111-52m-91 60 111-52m-91 60 111-52"/>
        <path className={styles.paperColumn} d="m194 68 104 39m-82-50 104 39"/>
        <path className={styles.paperText} d="m145 97 17-8m-9 17 19-9m19-1 18-9m-9 17 18-9m20-1 18-9m-9 17 18-9m20-1 17-8m-8 17 17-8"/>
        <path className={styles.sourceCell} data-source-cell d="m232 83 25-12 23 9-25 12z"/>
        <path className={styles.paperCorner} d="m322 83 20 3-20 10z"/>
        {/* Feed rollers, mounts, pinch points and registration ticks. */}
        <path className={styles.rollerShadow} d="m120 108 8-4 8 4-8 4zM328 88l8-4 8 4-8 4z"/>
        <ellipse className={styles.roller} cx="128" cy="108" rx="7" ry="3.2" transform="rotate(21 128 108)"/>
        <ellipse className={styles.roller} cx="336" cy="88" rx="7" ry="3.2" transform="rotate(-25 336 88)"/>
        <path className={styles.rollerHub} d="m125 108 3-1 3 2-3 1zM333 88l3-1 3 2-3 1z"/>
        <path className={styles.rail} d="m138 84 6-3m-3 9 6-3m-3 9 6-3m-3 9 6-3m-3 9 6-3M318 65l7 3m-11 5 7 3m-11 5 7 3m-11 5 7 3m-11 5 7 3"/>
        <path className={styles.registration} d="m117 103 5-3m-7 9 5-3m229-19 5-2m-7 9 5-2"/>
        {/* Scan carriage bridges the page; its amber status sits on the nose. */}
        <path className={styles.scanHousing} d="m147 71 105-49 39 15-105 50z"/>
        <path className={styles.scanSide} d="m186 87 105-50v12l-105 50z"/>
        <path className={styles.scanFront} d="m147 71 39 16v12l-39-16z"/>
        <path className={styles.scanSeam} d="m159 69 27 11m9-16 27 11m10-16 27 11m-73 40v7m42-20v7m41-27v7"/>
        <path className={styles.scanGlass} d="m158 74 93-43 20 8-93 43z"/>
        <line className={styles.scanLine} data-scan-line x1="165" y1="75" x2="270" y2="27" transform="translate(0 54)"/>
        <path className={styles.scanTick} d="m172 70 3 2m12-10 3 2m12-10 3 2m12-10 3 2m12-10 3 2m12-10 3 2"/>
        <circle className={styles.mismatch} data-mismatch-lamp cx="283" cy="43" r="4"/>
        <circle className={styles.lampRim} cx="283" cy="43" r="6.5"/>
        <path className={styles.button} d="m265 49 5-2 5 2-5 3z"/>
        <path className={styles.button} d="m250 56 5-2 5 2-5 3z"/>
        <path className={styles.vent} d="m300 43 7-3m-5 7 7-3m-5 7 7-3"/>
        {/* Eight flush fasteners and the inset operator panel. */}
        <g className={styles.screws}>
          <circle cx="82" cy="142" r="2"/><circle cx="215" cy="77" r="2"/><circle cx="363" cy="132" r="2"/><circle cx="230" cy="194" r="2"/>
          <circle cx="92" cy="167" r="2"/><circle cx="217" cy="216" r="2"/><circle cx="374" cy="154" r="2"/><circle cx="243" cy="224" r="2"/>
          <path d="m81 142 2-1m131 0 2-1m147-8 2-1m-134 63 2-1m-139-28 2-1m123 49 2-1m155-62 2-1m-131 70 2-1"/>
        </g>
        <path className={styles.panel} d="m102 151 43 16v17l-43-16z"/>
        <path className={styles.panelSeam} d="m109 155 29 11m-29-6 29 11m-29-6 19 7"/>
        <circle className={styles.panelLamp} cx="140" cy="175" r="2"/>
        {/* Front output slip: extracted value resolves to the opposite column. */}
        <path className={styles.outputSlip} d="m165 167 57 21v24l-57-21z"/>
        <path className={styles.outputRule} d="m172 175 37 14m-37-8 23 9"/>
        <path className={styles.outputWrongCell} data-output-cell d="m199 184 15 6v8l-15-6z"/>
        <path className={styles.outputClip} d="m216 180 7 3v8l-7-3z"/>
        {/* Cable glands, a looped lead, grille, latch and service edge. */}
        <path className={styles.cable} d="m381 146 13-6 6 3-4 9-9 6-5-2 5-7-6 3"/>
        <circle className={styles.cableGland} cx="382" cy="145" r="3"/>
        <path className={styles.cableDetail} d="m388 144 6-2m-4 5 6-3m-7 6 5-3"/>
        <path className={styles.grille} d="m313 171 28-13m-25 19 28-13m-24 19 27-13m-23 19 27-13"/>
        <path className={styles.latch} d="m203 230 12 4v5l-12-4z"/>
        <path className={styles.edgeHighlight} d="m63 142 155-73 163 61m-154 71 154-71"/>
      </svg>
      <button className={styles.replay} type="button" onClick={replay} disabled={reducedMotion || !canReplay} aria-label="Replay the document scan">
        Replay scan
      </button>
    </div>
  );
}
