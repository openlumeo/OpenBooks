import type { Metadata } from "next";

export const siteUrl = new URL("https://books.openlumeo.com");

export const statementSummary = "Open Books helps CA firms extract bank transactions, check closing balances and trace each amount to its source before signing off on client books.";
export const socialImage = {
  url: "/og.png",
  width: 1920,
  height: 1080,
  alt: "Open Books by Lumeo. Check bank balances before sign-off. A one-rupee mismatch holds the export.",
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
