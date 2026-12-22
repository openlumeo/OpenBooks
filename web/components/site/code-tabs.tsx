"use client";

/**
 * CodeTabs: tabbed code viewer (Interfaze "Works with the SDK you already use").
 * Tabs across the top, optional language selector, copy button, ARIA tabs with
 * arrow-key / Home / End navigation. Mono 13px in a hairline frame on white.
 *
 *   <CodeTabs
 *     label="Ways to run Open Books"
 *     tabs={[
 *       { id: "cli", label: "CLI", language: "bash", code: "npx @lumeo_hq/openbooks verify statement.pdf" },
 *       {
 *         id: "sdk", label: "SDK",
 *         variants: [
 *           { language: "ts", code: "import { verify } from \"@lumeo_hq/openbooks\";" },
 *           { language: "py", code: "from openbooks import verify" },
 *         ],
 *       },
 *       { id: "out", label: "Response", language: "json", code: "{ \"status\": \"released\" }" },
 *     ]}
 *   />
 *
 * Props
 *   tabs          one tab = { id, label } + either { language, code } or { variants: [{ language, code }] }.
 *                 When the active tab has ≥2 variants a language <select> appears; the chosen
 *                 language carries over to other tabs that offer it.
 *   label         accessible name for the tab list (required).
 *   defaultTabId  initially selected tab (defaults to the first).
 *   className     extra class on the frame.
 * With a single tab the tab strip becomes a plain title row.
 */
import { Check, Copy } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { highlight, type CodeLanguage } from "./highlight";
import styles from "./code-tabs.module.css";

export type CodeVariant = { language: CodeLanguage; code: string };
export type CodeTab = { id: string; label: string } & ({ language: CodeLanguage; code: string } | { variants: CodeVariant[] });

export type CodeTabsProps = {
  tabs: CodeTab[];
  label: string;
  defaultTabId?: string;
  storageKey?: string;
  className?: string;
};

export const LANGUAGE_LABELS: Record<CodeLanguage, string> = {
  ts: "TypeScript",
  py: "Python",
  bash: "Shell",
  json: "JSON",
  text: "Text",
};

function variantsOf(tab: CodeTab): CodeVariant[] {
  return "variants" in tab ? tab.variants : [{ language: tab.language, code: tab.code }];
}

function CodeBody({ code, language }: CodeVariant) {
  const tokens = useMemo(() => highlight(code.replace(/\n$/, ""), language), [code, language]);
  return (
    <code className={styles.code} data-language={language}>
      {tokens.map((token, index) =>
        token.type ? (
          <span key={index} className={styles[`tok-${token.type}`]}>
            {token.text}
          </span>
        ) : (
          token.text
        ),
      )}
    </code>
  );
}

export function CodeTabs({ tabs, label, defaultTabId, storageKey, className }: CodeTabsProps) {
  const baseId = useId();
  const [activeId, setActiveId] = useState(defaultTabId ?? tabs[0]?.id ?? "");
  const [preferred, setPreferred] = useState<CodeLanguage | null>(null);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const resetTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  useEffect(() => {
    if (!storageKey) return;
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved && tabs.some(tab => tab.id === saved)) setActiveId(saved);
    } catch { /* Private browsing can disable storage. */ }
  }, [storageKey, tabs]);

  const activeIndex = Math.max(0, tabs.findIndex((tab) => tab.id === activeId));
  const activeTab = tabs[activeIndex];
  if (!activeTab) return null;

  const variants = variantsOf(activeTab);
  const variant = variants.find((v) => v.language === preferred) ?? variants[0];
  if (!variant) return null;

  const tabId = (index: number) => `${baseId}-tab-${index}`;
  const panelId = `${baseId}-panel`;
  const selectId = `${baseId}-lang`;
  const single = tabs.length === 1;

  const select = (index: number) => {
    const next = tabs[index];
    if (!next) return;
    setActiveId(next.id);
    if (storageKey) {
      try { localStorage.setItem(storageKey, next.id); } catch { /* Optional preference. */ }
    }
    setCopy("idle");
    tabRefs.current[index]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = tabs.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = activeIndex === last ? 0 : activeIndex + 1;
    else if (event.key === "ArrowLeft") next = activeIndex === 0 ? last : activeIndex - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    if (next !== null) {
      event.preventDefault();
      select(next);
    }
  };

  const onCopy = async () => {
    window.clearTimeout(resetTimer.current);
    try {
      await navigator.clipboard.writeText(variant.code);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
    resetTimer.current = window.setTimeout(() => setCopy("idle"), 1800);
  };

  return (
    <div className={[styles.frame, className].filter(Boolean).join(" ")}>
      <div className={styles.bar}>
        {single ? (
          <span className={styles.title} id={tabId(0)}>
            {activeTab.label}
          </span>
        ) : (
          <div role="tablist" aria-label={label} className={styles.tabs}>
            {tabs.map((tab, index) => {
              const selected = index === activeIndex;
              return (
                <button
                  key={tab.id}
                  ref={(node) => {
                    tabRefs.current[index] = node;
                  }}
                  type="button"
                  role="tab"
                  id={tabId(index)}
                  aria-selected={selected}
                  aria-controls={panelId}
                  tabIndex={selected ? 0 : -1}
                  className={styles.tab}
                  onClick={() => select(index)}
                  onKeyDown={onKeyDown}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}
        <div className={styles.tools}>
          {variants.length > 1 ? (
            <>
              <label htmlFor={selectId} className="sr-only">
                Language
              </label>
              <select
                id={selectId}
                className={styles.select}
                value={variant.language}
                onChange={(event) => {
                  setPreferred(event.target.value as CodeLanguage);
                  setCopy("idle");
                }}
              >
                {variants.map((v) => (
                  <option key={v.language} value={v.language}>
                    {LANGUAGE_LABELS[v.language]}
                  </option>
                ))}
              </select>
            </>
          ) : null}
          <button type="button" className={styles.copy} onClick={onCopy} data-state={copy}>
            {copy === "copied" ? (
              <Check aria-hidden="true" className={styles.copyIcon} strokeWidth={1.75} />
            ) : (
              <Copy aria-hidden="true" className={styles.copyIcon} strokeWidth={1.75} />
            )}
            <span>{copy === "copied" ? "Copied" : copy === "failed" ? "Copy failed" : "Copy"}</span>
          </button>
          <span className="sr-only" aria-live="polite">
            {copy === "copied" ? "Code copied to clipboard" : copy === "failed" ? "Copy failed. Select the code and copy it manually." : ""}
          </span>
        </div>
      </div>
      <div
        id={panelId}
        role={single ? "region" : "tabpanel"}
        aria-labelledby={single ? undefined : tabId(activeIndex)}
        aria-label={single ? label : undefined}
        tabIndex={0}
        className={styles.panel}
      >
        <pre className={styles.pre}>
          <CodeBody language={variant.language} code={variant.code} />
        </pre>
      </div>
    </div>
  );
}
