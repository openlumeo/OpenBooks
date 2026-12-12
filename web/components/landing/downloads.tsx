"use client";

import { useEffect, useState } from "react";
import styles from "./downloads.module.css";

const packages = ["openbooks", "openbooks-mcp"];

export function Downloads() {
  const [counts, setCounts] = useState<number[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    Promise.all(packages.map(async name => {
      const response = await fetch("https://api.npmjs.org/downloads/point/last-week/@lumeo_hq/" + name, { signal: controller.signal });
      if (!response.ok) throw new Error("No download data");
      const { downloads } = await response.json();
      if (!Number.isSafeInteger(downloads) || downloads < 0) throw new Error("Invalid count");
      return downloads as number;
    })).then(setCounts).catch(() => {
      // Keep the strip hidden when npm cannot provide both figures.
    }).finally(() => clearTimeout(timeout));
    return () => controller.abort();
  }, []);
  if (!counts.length) return null;
  return (
    <section className={styles.strip} aria-label="Weekly npm package downloads">
      {counts.map((count, i) => (
        <a key={packages[i]} href={"https://www.npmjs.com/package/@lumeo_hq/" + packages[i]}>
          <strong>{count.toLocaleString("en-US")}</strong>
          {i === 0 ? "npm" : "MCP"} downloads · 7 days
        </a>
      ))}
    </section>
  );
}
