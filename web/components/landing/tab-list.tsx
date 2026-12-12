"use client";

import { useRef, type KeyboardEvent } from "react";
import styles from "./tab-list.module.css";

export type TabItem<T extends string> = { id: T; label: string };

export function tabIds(idBase: string, id: string) {
  return { tab: `${idBase}-tab-${id}`, panel: `${idBase}-panel-${id}` };
}

export function TabList<T extends string>({
  items,
  value,
  onChange,
  label,
  idBase,
}: {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  idBase: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = items.length - 1;
    const next =
      e.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : e.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : -1;
    const target = items[next];
    if (next < 0 || !target) return;
    e.preventDefault();
    onChange(target.id);
    refs.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className={styles.list}>
      {items.map((item, index) => {
        const ids = tabIds(idBase, item.id);
        const on = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="tab"
            id={ids.tab}
            aria-selected={on}
            aria-controls={ids.panel}
            tabIndex={on ? 0 : -1}
            data-on={on}
            className={styles.tab}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => onKey(e, index)}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
