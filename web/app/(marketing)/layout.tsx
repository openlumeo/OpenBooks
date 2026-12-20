import type { ReactNode } from "react";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteNav } from "@/components/site/site-nav";

const LP_JS_INIT = "document.documentElement.classList.add('lp-js')";

export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: LP_JS_INIT }} />
      <div className="site">
        <a href="#content" className="skip-link">Skip to content</a>
        <SiteNav />
        {children}
        <SiteFooter />
      </div>
    </>
  );
}
