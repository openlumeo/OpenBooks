/**
 * SitePage: shell for marketing subpages (/about, /tools, /contact, ...).
 * Renders <main id="content"> in the 48rem column with an H1 header (two-tone
 * when titleRest is given), a lede, optional intro content (e.g. buttons), the
 * page body, and the same schema.org StructuredData that PublicPage emitted.
 *
 *   <SitePage
 *     title="About Open Books"
 *     titleRest="Checked before it is released."     // optional muted second line
 *     description="Lumeo builds Open Books to ..."   // meta/schema description; default lede
 *     lead="Optional lede that differs from the description."
 *     intro={<ButtonLink href="/#demo">Try a sample statement</ButtonLink>}
 *     path="/about"
 *     type="AboutPage"
 *   >
 *     <Section id="why" title="Why the source matters">...</Section>
 *   </SitePage>
 *
 * Props
 *   title        H1 (line one) and schema `name`.
 *   titleRest    optional second, muted line of the H1.
 *   description  schema `description`; shown as the lede unless `lead` is set.
 *   lead         optional lede override (ReactNode). Pass null to hide the lede.
 *   intro        optional content under the lede (buttons, a KVList, a note).
 *   path, type, mainEntity   structured data, same as the old PublicPage.
 *                 Structured data is emitted when `path` and `type` are present.
 *   prose        apply document styles to raw children (h2, p, a, ol/li, section).
 *                 Used by the legacy PublicPage; new pages should compose
 *                 <Section> blocks instead.
 */
import type { ReactNode } from "react";
import { StructuredData } from "@/components/structured-data";
import { siteUrl } from "@/lib/site";
import { TwoTone } from "./two-tone";
import styles from "./site-page.module.css";

export type SitePageType = "AboutPage" | "ContactPage" | "CollectionPage" | "WebPage" | "FAQPage";

export type SitePageProps = {
  title: string;
  titleRest?: string;
  description: string;
  lead?: ReactNode | null;
  intro?: ReactNode;
  path?: string;
  type?: SitePageType;
  mainEntity?: Record<string, unknown>;
  prose?: boolean;
  className?: string;
  children?: ReactNode;
};

export function SitePage({
  title,
  titleRest,
  description,
  lead,
  intro,
  path,
  type,
  mainEntity,
  prose = false,
  className,
  children,
}: SitePageProps) {
  const lede = lead === undefined ? description : lead;
  const publisher = { "@type": "Organization", "@id": siteUrl.href + "#organization", name: "Lumeo", url: siteUrl.href };
  return (
    <main id="content" className={[styles.page, className].filter(Boolean).join(" ")}>
      <header className={`site-col ${styles.header}`}>
        <TwoTone as="h1" lead={title} rest={titleRest} />
        {lede ? <p className={`site-lede ${styles.lede}`}>{lede}</p> : null}
        {intro ? <div className={styles.intro}>{intro}</div> : null}
      </header>
      {children ? (
        prose ? <div className={`site-col ${styles.prose}`}>{children}</div> : children
      ) : null}
      {path && type ? (
        <StructuredData
          data={{
            "@context": "https://schema.org",
            "@type": type,
            name: title,
            description,
            url: new URL(path, siteUrl).href,
            publisher,
            mainEntity: mainEntity ?? publisher,
          }}
        />
      ) : null}
    </main>
  );
}
