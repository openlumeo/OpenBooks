import Link from "next/link";
import { BrandLockup } from "@/components/brand/brand-lockup";
import { SiteThemeToggle } from "@/components/site/site-theme-toggle";
import { Ridgeline } from "./ridgeline";

export function AccountHeader({ workspace = false }: { workspace?: boolean }) {
  return (
    <nav className="paper-bar" aria-label="Open Books">
      <Link href="/" aria-label="Open Books home"><BrandLockup markSize={22} /></Link>
      {workspace && <Link href="/app">Workspace</Link>}
      <Link href="/docs">Docs</Link>
      <SiteThemeToggle />
    </nav>
  );
}

export function PaperHorizon() {
  return <div className="paper-horizon" aria-hidden="true"><Ridgeline /></div>;
}
