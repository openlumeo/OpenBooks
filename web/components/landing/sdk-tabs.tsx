"use client";

import { useState } from "react";
import { TabList, tabIds } from "./tab-list";
import { SDK_TABS } from "./two-ways-data";
import styles from "./two-ways.module.css";

type TabId = (typeof SDK_TABS)[number]["id"];

export function SdkTabs() {
  const [id, setId] = useState<TabId>("node");
  const [copied, setCopied] = useState(false);
  const current = SDK_TABS.find((tab) => tab.id === id);
  const ids = tabIds("sdk", id);

  const copy = () => {
    if (!current) return;
    navigator.clipboard
      .writeText(current.code)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      })
      .catch(() => setCopied(false));
  };

  return (
    <>
      <TabList items={SDK_TABS} value={id} onChange={setId} label="Two ways in: the npm package and the MCP server." idBase="sdk" />
      <div role="tabpanel" id={ids.panel} aria-labelledby={ids.tab} tabIndex={0} className={styles.panel}>
        <pre className={styles.code}>
          <code>{current?.code}</code>
        </pre>
        <button type="button" className={styles.copy} onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </>
  );
}
