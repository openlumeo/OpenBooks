import { describe, expect, it } from "vitest";
import type { LeaderboardEntry } from "@/lib/benchmark/store";
import { isLeaderboard, percent, rankBars } from "@/components/landing/benchmarks-data";

const entry = (id: string, model: string, overall: number) =>
  ({ id, provider: "openai", model, taskSet: "core", overall, releaseAccuracy: overall, fieldAccuracy: overall, efficiency: overall, safety: overall, criticalErrors: 0, createdAt: "2026-01-01" }) as unknown as LeaderboardEntry;

describe("benchmark bars", () => {
  it("sorts by metric and flags the leader", () => {
    const bars = rankBars([entry("a", "m1", 0.5), entry("b", "m2", 0.9)], "overall");
    expect(bars.map((b) => b.id)).toEqual(["b", "a"]);
    expect(bars[0]?.leader).toBe(true);
    expect(bars[1]?.leader).toBe(false);
  });

  it("keeps nano rows that fall outside the top", () => {
    const many = Array.from({ length: 10 }, (_, i) => entry(`e${i}`, `big-${i}`, 0.9 - i * 0.01));
    const bars = rankBars([...many, entry("n", "gpt-nano", 0.1)], "overall", 8);
    expect(bars).toHaveLength(9);
    expect(bars.at(-1)?.nano).toBe(true);
  });

  it("validates the payload and formats percent", () => {
    expect(isLeaderboard({ entries: [] })).toBe(true);
    expect(isLeaderboard({ error: "x" })).toBe(false);
    expect(percent(0.9234)).toBe("92.3%");
  });
});
