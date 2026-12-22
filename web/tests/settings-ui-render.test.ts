import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ErrorBanner, OneTimeKeyField, QuotaPolicy } from "@/app/app/settings/api/settings";

const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), "utf8");

describe("ErrorBanner", () => {
  it("offers a Refresh button beside a refresh-before-retrying error", () => {
    const markup = renderToStaticMarkup(
      createElement(ErrorBanner, { message: "Could not confirm key creation.", busy: false, onRefresh: () => {} }),
    );
    expect(markup).toContain(">Refresh</button>");
    expect(markup).toContain('role="alert"');
  });

  it("shows no Refresh button when there is no refresh action", () => {
    const markup = renderToStaticMarkup(createElement(ErrorBanner, { message: "Bad input.", busy: false }));
    expect(markup).not.toContain("Refresh</button>");
  });
});

describe("QuotaPolicy", () => {
  it("splits the usage policy into separate short paragraphs", () => {
    const markup = renderToStaticMarkup(createElement(QuotaPolicy));
    expect(markup.match(/<p>/g)?.length).toBe(4);
    expect(markup).toContain("<p>No charges apply.</p>");
    expect(markup).toContain("Check the request ID first.</p>");
  });
});

describe("OneTimeKeyField", () => {
  it("uses a short accessible name and points the input at a visible hint", () => {
    const markup = renderToStaticMarkup(
      createElement(OneTimeKeyField, { secret: "sk_live_test", hintId: "secret-hint" }),
    );
    expect(markup).toContain("<label>One-time key<input");
    expect(markup).toContain('aria-describedby="secret-hint"');
    expect(markup).toContain('id="secret-hint"');
    expect(markup).toContain("Shown only once.");
  });
});

describe("settings styling", () => {
  it("uses an existing theme token for the warning border, not a hard-coded amber", () => {
    const css = read("../app/app/settings/api/settings.module.css");
    expect(css).not.toContain("#b45309");
    expect(css).toContain(".bannerWarn { border-left-color: var(--accent-2); }");
  });
});
