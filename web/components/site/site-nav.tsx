"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { BrandLockup } from "@/components/brand/brand-lockup";
import { SiteThemeToggle } from "./site-theme-toggle";
import styles from "./site-nav.module.css";

export const SITE_NAV_LINKS = [
  { href: "/docs", label: "Docs" },
  { href: "/benchmark", label: "Benchmark" },
  { href: "/tools", label: "Tools" },
  { href: "/get-started", label: "Get Started" },
  { href: "/about", label: "About" },
] as const;

export const SITE_WORKSPACE_LINK = { href: "/app", label: "Open Workspace" } as const;

function isCurrent(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SiteNav() {
  const pathname = usePathname();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className={styles.bar}>
      <div className={styles.inner}>
        <Link href="/" className={styles.brand} aria-label="Open Books by Lumeo, home">
          <BrandLockup markSize={22} />
        </Link>

        <nav aria-label="Primary" className={styles.nav} data-open={open ? "" : undefined}>
          <ul id={listId} className={styles.links}>
            {SITE_NAV_LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className={styles.link}
                  aria-current={isCurrent(pathname, link.href) ? "page" : undefined}
                  onClick={() => setOpen(false)}
                >
                  {link.label}
                </Link>
              </li>
            ))}
            <li className={styles.mobileOnly}>
              <Link href={SITE_WORKSPACE_LINK.href} className={styles.link} onClick={() => setOpen(false)}>
                {SITE_WORKSPACE_LINK.label}
              </Link>
            </li>
          </ul>
        </nav>

        <div className={styles.end}>
          <SiteThemeToggle />
          <Link href={SITE_WORKSPACE_LINK.href} className={`${styles.link} ${styles.workspace}`}>
            {SITE_WORKSPACE_LINK.label}
          </Link>
          <button
            ref={buttonRef}
            type="button"
            className={styles.menuButton}
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X aria-hidden="true" className={styles.menuIcon} strokeWidth={1.75} /> : <Menu aria-hidden="true" className={styles.menuIcon} strokeWidth={1.75} />}
            <span>Menu</span>
          </button>
        </div>
      </div>
    </header>
  );
}
