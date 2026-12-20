import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Inter } from "next/font/google";
import { ThemeScript } from "@/components/brand/theme-script";
import { siteUrl, socialImage, statementSummary } from "@/lib/site";
import "./globals.css";
import "./styles/paper.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: { default: "Open Books by Lumeo", template: "%s | Open Books" },
  description: statementSummary,
  applicationName: "Open Books",
  keywords: [
    "bank statement parser",
    "CAMT.053 parser",
    "financial document extraction",
    "bank statement to JSON",
    "OCR bank statements",
    "reconciliation",
    "MCP server",
    "Model Context Protocol",
    "@lumeo_hq/openbooks",
    "openbooks-mcp",
    "Lumeo",
  ],
  authors: [{ name: "Lumeo", url: "https://books.openlumeo.com" }],
  creator: "Lumeo",
  publisher: "Lumeo",
  category: "technology",
  formatDetection: { email: false, address: false, telephone: false },
  openGraph: {
    type: "website",
    siteName: "Open Books by Lumeo",
    locale: "en_IN",
    images: [socialImage],
  },
  twitter: { card: "summary_large_image", images: [socialImage] },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0b0f08" },
    { media: "(prefers-color-scheme: light)", color: "#f7f9f6" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN" data-theme="light" className={`${GeistSans.variable} ${GeistMono.variable} ${inter.variable}`} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body>{children}</body>
    </html>
  );
}
