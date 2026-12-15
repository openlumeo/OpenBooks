"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./downloads.module.css";

type PackageCount = { count: number; period: "last-year" | "2025-12-13:2026-12-12" };
type Counts = { openbooks: PackageCount | null; mcp: PackageCount | null };

const refreshMs = 5 * 60 * 1000;
const animationMs = 900;

function isPackageCount(value: unknown): value is PackageCount {
  if (typeof value !== "object" || value === null || !("count" in value) || !("period" in value)) return false;
  const { count, period } = value;
  return typeof count === "number" && Number.isSafeInteger(count) && count >= 0 &&
    (period === "last-year" || period === "2025-12-13:2026-12-12");
}

export function Downloads() {
  const [counts, setCounts] = useState<Counts>({ openbooks: null, mcp: null });
  const [visibleCounts, setVisibleCounts] = useState<Counts>({ openbooks: null, mcp: null });
  const [inView, setInView] = useState(false);
  const hasAnimated = useRef(false);
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (counts.openbooks === null && counts.mcp === null) return;
    const root = rootRef.current;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    if (!root) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) setInView(true);
    }, { threshold: 0.25 });
    observer.observe(root);
    return () => observer.disconnect();
  }, [counts]);

  useEffect(() => {
    let active = true;
    let controller: AbortController | null = null;
    const load = async () => {
      controller?.abort();
      controller = new AbortController();
      try {
        const response = await fetch("/api/package-downloads", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) return;
        const result = await response.json() as Partial<Counts>;
        if (active) {
          const nextCounts = {
            openbooks: isPackageCount(result.openbooks) ? result.openbooks : null,
            mcp: isPackageCount(result.mcp) ? result.mcp : null,
          };
          setCounts(nextCounts);
          if (hasAnimated.current) setVisibleCounts(nextCounts);
        }
      } catch {
        // Keep any available figures when npm is unavailable.
      }
    };
    void load();
    const interval = window.setInterval(() => {
      controller?.abort();
      void load();
    }, refreshMs);
    return () => {
      active = false;
      controller?.abort();
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!inView || hasAnimated.current || (counts.openbooks === null && counts.mcp === null)) return;
    hasAnimated.current = true;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      setVisibleCounts(counts);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const animate = (now: number) => {
      const progress = Math.min(1, (now - start) / animationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setVisibleCounts({
        openbooks: counts.openbooks === null ? null : { ...counts.openbooks, count: Math.floor(counts.openbooks.count * eased) },
        mcp: counts.mcp === null ? null : { ...counts.mcp, count: Math.floor(counts.mcp.count * eased) },
      });
      if (progress < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [counts, inView]);

  const entries = [
    { key: "openbooks", packageName: "openbooks", label: "Open Books npm package" },
    { key: "mcp", packageName: "openbooks-mcp", label: "Open Books MCP package" },
  ] as const;
  const available = entries.filter(({ key }) => counts[key] !== null);

  if (available.length === 0) return null;
  return (
    <section ref={rootRef} className={styles.strip} aria-label="npm package downloads in the last 12 months">
      {available.map(({ key, packageName, label }) => (
        <a key={key} href={counts[key]?.period === "last-year"
          ? `https://www.npmjs.com/package/@lumeo_hq/${packageName}`
          : `https://api.npmjs.org/downloads/point/2025-12-13:2026-12-12/@lumeo_hq/${packageName}`}>
          <strong>{(visibleCounts[key]?.count ?? 0).toLocaleString("en-US")}</strong>
          {label} downloads · {counts[key]?.period === "last-year" ? "last 12 months" : "12 months ending Dec 12, 2026"}
        </a>
      ))}
    </section>
  );
}
