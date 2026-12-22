"use client";

import { useEffect, useState } from "react";
import { downloadSnapshot, isDownloadCount, npmPackage, roundedDownloads, type DownloadCount } from "@/lib/package-downloads";
import styles from "./proof-strip.module.css";

const npmUrl = `https://www.npmjs.com/package/${npmPackage}`;

export function DownloadStat() {
  const [count, setCount] = useState<DownloadCount>(downloadSnapshot);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/package-downloads", { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: unknown) => {
        if (isDownloadCount(body)) setCount(body);
      })
      .catch(() => {
        // Keep the snapshot when the count cannot be loaded.
      });
    return () => controller.abort();
  }, []);

  return (
    <a
      href={npmUrl}
      className={styles.statLink}
      target="_blank"
      rel="noopener noreferrer"
      title={`${count.downloads.toLocaleString("en-US")} npm downloads of ${npmPackage}, ${count.start} to ${count.end}`}
    >
      <strong>{roundedDownloads(count.downloads)}</strong> npm downloads in the past year
    </a>
  );
}
