import type { Metadata } from "next";

export const siteUrl = new URL("https://books.openlumeo.com");

export const statementSummary = "Open Books verifies financial statements by tracing values to their source, catching misplaced entries and checking the arithmetic before export.";
export const socialImage = {
  url: "/social-card",
  width: 1200,
  height: 630,
  alt: "Open Books by Lumeo: Turn your financial statements into verifiable data. Trace each value to its source and check the arithmetic before export.",
};

export function pageMetadata({
  title, description, path,
}: { title: string; description: string; path: string }): Metadata {
  const socialTitle = path === "/" ? title : title + " | Open Books";
  const images = [socialImage];
  return {
    title: path === "/" ? { absolute: title } : title,
    description,
    robots: { index: true, follow: true, "max-image-preview": "large" },
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      locale: "en_IN",
      title: socialTitle,
      description,
      siteName: "Open Books by Lumeo",
      url: path,
      images,
    },
    twitter: { card: "summary_large_image", title: socialTitle, description, images },
  };
}
