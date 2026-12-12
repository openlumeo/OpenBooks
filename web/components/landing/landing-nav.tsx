"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BrandLockup } from "@/components/brand/brand-lockup";
import { ThemeToggle } from "@/components/brand/theme-toggle";
import styles from "./landing-nav.module.css";

export function NavSentinel() {
  return <div aria-hidden="true" data-nav-sentinel className="lp-nav-sentinel" />;
}

export function LandingNav() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const sentinel = document.querySelector("[data-nav-sentinel]");
    if (!sentinel || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (entry) setScrolled(!entry.isIntersecting);
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const prev = root.style.scrollPaddingTop;
    root.style.scrollPaddingTop = "72px";
    return () => {
      root.style.scrollPaddingTop = prev;
    };
  }, []);

  return (
    <nav
      aria-label="Primary"
      data-scrolled={scrolled ? "true" : "false"}
      className={styles.nav}
    >
      <div className={styles.inner}>
        <Link href="/" className={styles.brand} aria-label="Open Books by Lumeo, home">
          <BrandLockup markSize={26} />
        </Link>
        <div className={styles.links}>
          <Link href="#playground" className={styles.link}>Playground</Link>
          <Link href="#finance" className={`${styles.link} ${styles.firms}`}>For firms</Link>
          <Link href="#how-it-works" className={styles.link}>How it works</Link>
          <Link href="/docs" className={styles.link}>Docs</Link>
        </div>
        <div className={styles.right}>
          <Link href="/app" className={styles.link}>Workspace</Link>
          <ThemeToggle className={styles.toggle} />
        </div>
      </div>
    </nav>
  );
}
