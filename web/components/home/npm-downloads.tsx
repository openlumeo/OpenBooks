"use client";

import { useEffect, useState } from "react";
import { packages, type PackageDownloads } from "@/lib/npm-downloads";
import styles from "./npm-downloads.module.css";

const numbers = new Intl.NumberFormat("en-US");
const dates = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const refreshMs = 5 * 60 * 1000;

function PackageStat({ name, stats, loading }: {
  name: string;
  stats: PackageDownloads | null;
  loading: boolean;
}) {
  const peak = Math.max(1, ...(stats?.daily ?? []));
  const weekly = stats?.daily.reduce((sum, count) => sum + count, 0);
  return (
    <article className={styles.stat}>
      <a href={"https://www.npmjs.com/package/" + name} target="_blank" rel="noopener noreferrer">
        {name} <span aria-hidden="true">↗</span>
      </a>
      <div className={styles.values}>
        <div>
          <strong>{stats?.total != null ? numbers.format(stats.total) : loading ? "…" : "—"}</strong>
          <span>{!loading && stats?.total == null ? "Total unavailable" : "All time"}</span>
        </div>
        <div className={styles.week}>
          <div className={styles.chart}>
            {stats?.daily.map((count, i) => {
              const date = dates.format(Date.parse(stats.start) + i * 86400000);
              const label = date + " · " + numbers.format(count) + " downloads";
              return (
                <span key={i} tabIndex={0} role="img" aria-label={label} data-note={label}>
                  <i style={{ height: count ? Math.max(6, 100 * count / peak) + "%" : 0 }} />
                </span>
              );
            })}
          </div>
          <span>{weekly != null ? numbers.format(weekly) + " · " : ""}Last 7 days</span>
        </div>
      </div>
    </article>
  );
}

export function NpmDownloads() {
  const [results, setResults] = useState<(PackageDownloads | null)[]>();
  useEffect(() => {
    const controller = new AbortController();
    let previous = 0;
    async function refresh() {
      if (document.hidden || Date.now() - previous < refreshMs) return;
      previous = Date.now();
      try {
        const res = await fetch("/api/npm-downloads", { signal: controller.signal, cache: "no-store" });
        if (!res.ok) throw new Error("npm statistics unavailable");
        const data: unknown = await res.json();
        if (!Array.isArray(data)) throw new Error("npm statistics malformed");
        setResults(data as (PackageDownloads | null)[]);
      } catch {
        if (!controller.signal.aborted) setResults((prev) => prev ?? []);
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, refreshMs);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const end = results?.find((result) => result)?.end;
  return (
    <section id="downloads" className={"site-col " + styles.section} aria-labelledby="npm-heading">
      <div className={styles.head}>
        <h2 id="npm-heading">npm downloads</h2>
        {end && results?.every((result) => !result || result.end === end) && (
          <time dateTime={end}>Through {dates.format(Date.parse(end))} {end.slice(0, 4)}</time>
        )}
      </div>
      <div className={styles.packages}>
        {packages.map((name, i) => (
          <PackageStat key={name} name={name} stats={results?.[i] ?? null} loading={!results} />
        ))}
      </div>
    </section>
  );
}
