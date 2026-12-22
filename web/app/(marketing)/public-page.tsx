import type { ReactNode } from "react";
import { SitePage } from "@/components/site/site-page";

type PublicPageProps = {
  title: string;
  description: string;
  path: string;
  type: "AboutPage" | "ContactPage" | "CollectionPage";
  children: ReactNode;
  mainEntity?: Record<string, unknown>;
};

/**
 * Legacy subpage shell. Delegates to the new SitePage (same column, H1 header
 * and StructuredData) and applies prose styles to the raw children these pages
 * still render. New pages should use SitePage + Section directly.
 */
export function PublicPage({ title, description, path, type, children, mainEntity }: PublicPageProps) {
  return (
    <SitePage title={title} description={description} path={path} type={type} mainEntity={mainEntity} prose>
      {children}
    </SitePage>
  );
}
