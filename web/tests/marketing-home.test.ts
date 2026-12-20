import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import LandingPage from "@/app/(marketing)/page";
import { features } from "@/lib/claims";
import { questions } from "@/lib/statement-questions";

const markup = renderToStaticMarkup(LandingPage());

it("keeps the complete homepage in reading order before hydration", () => {
  const ids = ["hero", "get-started", "downloads", "playground", "announcement", "formats", "properties",
    "conventions", "workflow", "checks", "evidence", "outcomes", "developers", "deployment",
    "benchmarks", "architecture", "guides", "faq"];
  let last = -1;
  for (const id of ids) {
    const offset = markup.indexOf('id="' + id + '"');
    expect(offset, id).toBeGreaterThan(last);
    last = offset;
  }
  expect(markup.match(/<h1\b/g)).toHaveLength(1);
  expect(markup.match(/<canvas/g)).toHaveLength(2);
  expect(markup).toContain('<h1 aria-label="Open Books">');
  expect(markup).toContain('viewBox="0 0 252 45"');
  expect(markup).toContain('href="/bank-statement-calculator"');
  expect(markup).toContain('href="/app"');
  expect(markup).not.toMatch(/<video|20 MB|six refusal|69 synthetic|27\/27|trusted by|100\+ languages|defaults? to day-first/i);
});

it("publishes the same answers and feature register as the visible site", () => {
  const data = [...markup.matchAll(/<script type="application\/ld\+json">(.+?)<\/script>/g)]
    .map(match => JSON.parse(match[1]!));
  expect(data.find(item => item["@type"] === "SoftwareApplication").featureList).toEqual(features);
  expect(data.find(item => item["@type"] === "FAQPage").mainEntity).toEqual(
    questions.map(({ question, answer }) => ({
      "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer },
    })),
  );
  const visible = markup.replace(/<script.*?<\/script>/g, "");
  for (const { question, answer } of questions) {
    expect(visible).toContain(question);
    expect(visible).toContain(answer);
  }
});
