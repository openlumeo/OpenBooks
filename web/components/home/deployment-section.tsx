"use client";

import { useEffect, useState } from "react";
import { Section, SpecCards, type KVRow } from "@/components/site";
import { deployments } from "@/lib/claims";

type Counts = Partial<Record<"openbooks" | "pypi", { count: number; period: string } | null>>;

export function DeploymentSection() {
  const [counts, setCounts] = useState<Counts>({});
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/package-downloads", { signal: controller.signal })
      .then(response => response.ok ? response.json() : {})
      .then(data => setCounts(data ?? {}))
      .catch(() => {}); // The cards remain useful offline.
    return () => controller.abort();
  }, []);

  return (
    <Section id="deployment" title="Runs where your files are allowed to go">
      <SpecCards cards={deployments.map(card => {
        const stats = "registry" in card ? counts[card.registry] : null;
        const rows: KVRow[] = card.rows.map(({ key, value }) => ({ key, value: String(value), mono: false }));
        if (stats) rows.push({ key: "Downloads", value: stats.count.toLocaleString("en-IN") + " · " + stats.period, mono: true });
        return { ...card, rows };
      })} />
    </Section>
  );
}
