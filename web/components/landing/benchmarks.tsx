"use client";

import { useEffect, useState, type CSSProperties } from "react";
import Link from "next/link";
import { Section } from "./section";
import sectionStyles from "./section.module.css";
import { TabList, tabIds } from "./tab-list";
import { METRICS, isLeaderboard, percent, rankBars, type Metric } from "./benchmarks-data";
import type { LeaderboardEntry } from "@/lib/benchmark/store";
import styles from "./benchmarks.module.css";

const HEADING = "How models score on Open Books bench.";

type Data = LeaderboardEntry[] | null | "down";

function Results({ data, metric }: { data: Data; metric: Metric }) {
  if (data === null) {
    return (
      <>
        <div className={styles.shimmer} aria-hidden="true" />
        <span className="sr-only">Loading results</span>
      </>
    );
  }
  if (data === "down") return <p className="t-body-sm">The leaderboard is unavailable right now.</p>;
  if (data.length === 0) return <p className="t-body-sm">No results yet.</p>;
  return (
    <ol className={styles.bars}>
      {rankBars(data, metric).map((b) => (
        <li key={b.id} data-leader={b.leader} data-nano={b.nano}>
          <span className={styles.name}>{b.name}</span>
          <span className={styles.track}>
            <span className={styles.fill} style={{ "--v": b.value } as CSSProperties} />
          </span>
          <span className="t-mono">{percent(b.value)}</span>
        </li>
      ))}
    </ol>
  );
}

export function Benchmarks() {
  const [data, setData] = useState<Data>(null);
  const [metric, setMetric] = useState<Metric>("overall");

  useEffect(() => {
    const ac = new AbortController();
    fetch("/api/benchmark/leaderboard", { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((v: unknown) => setData(isLeaderboard(v) ? v.entries : "down"))
      .catch(() => {
        if (!ac.signal.aborted) setData("down");
      });
    return () => ac.abort();
  }, []);

  const ids = tabIds("bm", metric);

  return (
    <Section
      id="benchmarks"
      aside={<Link href="/benchmark">Full leaderboard →</Link>}
      heading={HEADING}
    >
      <p className={`t-lede ${sectionStyles.lede}`}>
        Results from the public agent benchmark, re-scored on our server. Higher is better.
      </p>
      <div className={`lp-glass ${styles.card}`}>
        <TabList items={METRICS} value={metric} onChange={setMetric} label={HEADING} idBase="bm" />
        <div role="tabpanel" id={ids.panel} aria-labelledby={ids.tab} tabIndex={0}>
          <Results data={data} metric={metric} />
        </div>
        <ul className={styles.legend}>
          <li data-k="leader">Leader</li>
          <li data-k="nano">OpenAI nano models</li>
        </ul>
      </div>
    </Section>
  );
}
