import type { NextConfig } from "next";
import { createMDX } from "fumadocs-mdx/next";

export const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https://uploads.books.openlumeo.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async redirects() {
    // Old paths Google still requests (Search Console 404s, Dec 2026).
    return [
      { source: "/tax", destination: "/docs/tax-and-workpapers", permanent: true },
      { source: "/core", destination: "/docs/architecture", permanent: true },
      { source: "/mcp", destination: "/docs/mcp", permanent: true },
    ];
  },
  async rewrites() {
    return [{ source: "/AGENTS.md", destination: "/agents.md" }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: CSP },
        ],
      },
      {
        source: "/",
        headers: [{
          key: "Link",
          value: [
            '</.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"',
            '</openapi.json>; rel="service-desc"; type="application/vnd.oai.openapi+json"',
            '</docs>; rel="service-doc"; type="text/html"',
            '</.well-known/agent-skills/index.json>; rel="agent-skills"; type="application/json"',
            '</.well-known/ard.json>; rel="ard"; type="application/json"',
            '</agents.md>; rel="alternate"; type="text/markdown"',
          ].join(", "),
        }],
      },
    ];
  },
};

export default createMDX()(nextConfig);
