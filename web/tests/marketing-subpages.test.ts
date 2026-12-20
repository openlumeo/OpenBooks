import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import MarketingLayout from "@/app/(marketing)/layout";
import About from "@/app/(marketing)/about/page";
import Benchmark from "@/app/(marketing)/benchmark/page";
import Calculator from "@/app/(marketing)/bank-statement-calculator/page";
import Contact from "@/app/(marketing)/contact/page";
import Download from "@/app/(marketing)/download/page";
import Setup from "@/app/(marketing)/get-started/page";
import Tools from "@/app/(marketing)/tools/page";
import { loadLeaderboard } from "@/lib/benchmark/runtime";

vi.mock("@/lib/benchmark/runtime", () => ({ loadLeaderboard: vi.fn(async () => []) }));
afterEach(() => vi.unstubAllEnvs());

describe("marketing subpages", () => {
  const pages = [
    [About, "About Open Books"],
    [Benchmark, "Benchmark"],
    [Calculator, "Balance calculator"],
    [Contact, "Contact Lumeo"],
    [Download, "Agent kit"],
    [Setup, "Get started"],
    [Tools, "Tools"],
  ] as const;

  for (const [page, title] of pages) {
    it(`renders ${title} in the shared shell and links to existing guides`, async () => {
      const markup = renderToStaticMarkup(createElement(MarketingLayout, { children: await page() }));
      expect(markup).toContain("<nav");
      expect(markup).toContain("<footer");
      expect(markup.match(/<h1\b/g)).toHaveLength(1);
      expect(markup.match(/<h1[\s\S]+?<\/h1>/)?.[0]).toContain(title);
      for (const [, slug] of markup.matchAll(/href="\/docs\/([\w-]+)"/g)) {
        expect(existsSync(`content/docs/${slug}.mdx`), `Missing guide: ${slug}`).toBe(true);
      }
    });
  }

  it("shows the actual archive digest and byte count", async () => {
    const archive = readFileSync("public/downloads/openbooks-harness.zip");
    vi.stubEnv("KIT_ARCHIVE_SIZE", String(archive.length));
    vi.stubEnv("KIT_ARCHIVE_SHA256", createHash("sha256").update(archive).digest("hex"));
    const markup = renderToStaticMarkup(await Download());
    expect(markup).toContain(createHash("sha256").update(archive).digest("hex"));
    expect(markup).toContain(archive.length.toLocaleString("en-US") + " bytes");
  });

  it("distinguishes an empty leaderboard from an unavailable store", async () => {
    expect(renderToStaticMarkup(await Benchmark())).toContain("No verified runs yet.");
    vi.mocked(loadLeaderboard).mockImplementationOnce(() => { throw new Error("Database unavailable"); });
    expect(renderToStaticMarkup(await Benchmark())).toContain("temporarily unavailable");
  });
});
