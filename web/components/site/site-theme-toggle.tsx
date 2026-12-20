"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { THEME_STORAGE_KEY } from "@/components/brand/theme-script";
import styles from "./site-nav.module.css";

type Theme = "dark" | "light";

function readSiteTheme(): Theme {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

export function SiteThemeToggle({ className = "" }: { className?: string }) {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    setTheme(readSiteTheme());
  }, []);

  const toggle = () => {
    const next: Theme = readSiteTheme() === "dark" ? "light" : "dark";
    const root = document.documentElement;
    root.classList.add("theme-switching");
    root.setAttribute("data-theme", next);
    void root.offsetHeight;
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => root.classList.remove("theme-switching")));
    setTheme(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Storage can be unavailable (private mode); the choice still applies to this page.
    }
  };

  const label = theme === null ? "Toggle colour theme" : `Switch to ${theme === "dark" ? "light" : "dark"} theme`;

  return (
    <button type="button" onClick={toggle} className={`theme-toggle ${styles.toggle} ${className}`} aria-label={label} title={label}>
      <span className="theme-toggle-icon" aria-hidden="true">
        <Moon className={styles.iconMoon} />
        <Sun className={styles.iconSun} />
      </span>
    </button>
  );
}
