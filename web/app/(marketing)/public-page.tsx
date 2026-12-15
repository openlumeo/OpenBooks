import Link from "next/link";
import type { ReactNode } from "react";
import { StructuredData } from "@/components/structured-data";
import { siteUrl } from "@/lib/site";
import styles from "./public-page.module.css";

type PublicPageProps = {
  title: string;
  description: string;
  path: string;
  type: "AboutPage" | "ContactPage" | "CollectionPage";
  children: ReactNode;
  mainEntity?: Record<string, unknown>;
};

export function PublicPage({ title, description, path, type, children, mainEntity }: PublicPageProps) {
  const publisher = { "@type": "Organization", "@id": siteUrl.href + "#organization", name: "Lumeo", url: siteUrl.href };
  return (
    <main id="content" className={styles.page}>
      <Link href="/">Open Books by Lumeo</Link>
      <h1>{title}</h1>
      <p>{description}</p>
      {children}
      <StructuredData data={{
        "@context": "https://schema.org", "@type": type, name: title, description,
        url: new URL(path, siteUrl).href, publisher, mainEntity: mainEntity ?? publisher,
      }} />
    </main>
  );
}
