import type { LeaderboardEntry } from "@/lib/benchmark/store";

export type Metric = "overall" | "fieldAccuracy" | "releaseAccuracy" | "safety";

export const METRICS: readonly { id: Metric; label: string }[] = [
  { id: "overall", label: "Overall" },
  { id: "fieldAccuracy", label: "Field accuracy" },
  { id: "releaseAccuracy", label: "Release accuracy" },
  { id: "safety", label: "Safety" },
];

export const NANO = /nano/i;

export type Bar = { id: string; name: string; value: number; leader: boolean; nano: boolean };

export function isLeaderboard(v: unknown): v is { entries: LeaderboardEntry[] } {
  return typeof v === "object" && v !== null && Array.isArray((v as { entries?: unknown }).entries);
}

export function rankBars(entries: readonly LeaderboardEntry[], metric: Metric, top = 8): Bar[] {
  const sorted = [...entries].sort((a, b) => b[metric] - a[metric]);
  const best = sorted[0]?.[metric];
  const shown = [...sorted.slice(0, top), ...sorted.slice(top).filter((e) => NANO.test(e.model))];
  return shown.map((e) => ({
    id: e.id,
    name: `${e.provider} ${e.model}`,
    value: e[metric],
    leader: e[metric] === best,
    nano: NANO.test(e.model),
  }));
}

export function percent(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}
