import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import nextConfig from "../next.config";
import sitemap from "@/app/sitemap";
import { GET as guide } from "@/app/agents.md/route";
import { GET as index } from "@/app/.well-known/agent-skills/index.json/route";
import { GET as skill } from "@/app/.well-known/agent-skills/openbooks-verify/SKILL.md/route";
import { GET as catalog } from "@/app/.well-known/api-catalog/route";
import { GET as directory } from "@/app/.well-known/ard.json/route";
import { GET as alias } from "@/app/.well-known/ai-catalog.json/route";
import { GET as plugin } from "@/app/.well-known/ai-plugin.json/route";
import { GET as openapi } from "@/app/openapi.json/route";
import { siteUrl } from "@/lib/site";

vi.mock("@/lib/docs", () => ({ docs: { getPages: () => [] } }));

describe("public discovery", () => {
  it("lists canonical marketing pages in the sitemap", () => {
    const urls = sitemap().map(({ url }) => url);
    for (const path of ["/bank-statement-calculator", "/get-started", "/benchmark"]) {
      expect(urls).toContain(new URL(path, siteUrl).href);
    }
  });

  it("links the public guide, catalog and directory without exposing workspace instructions", async () => {
    const headers = await nextConfig.headers!();
    const links = headers.find(rule => rule.source === "/")?.headers.find(h => h.key === "Link")?.value;
    for (const rel of ["agent-skills", "service-desc", "service-doc", "alternate", "api-catalog", "ard"]) {
      expect(links).toContain('rel="' + rel + '"');
    }
    expect(await nextConfig.rewrites!()).toContainEqual({ source: "/AGENTS.md", destination: "/agents.md" });
    const text = await guide().text();
    expect(text).toContain("# Open Books by Lumeo");
    expect(text).toContain("/.well-known/agent-skills/openbooks-verify/SKILL.md");
    expect(text).not.toMatch(/node_modules|[A-Z]:\\|nextjs-agent-rules/);
  });

  it("matches the skill digest against the exact published LF bytes", async () => {
    const manifest = await index().json();
    expect(manifest.$schema).toBe("https://schemas.agentskills.io/discovery/0.2.0/schema.json");
    const artifact = skill();
    expect(artifact.headers.get("content-type")).toContain("text/markdown");
    const bytes = new Uint8Array(await artifact.arrayBuffer());
    expect(bytes.includes(13)).toBe(false);
    const entry = manifest.skills[0];
    expect(entry).toMatchObject({
      name: "openbooks-verify",
      type: "skill-md",
      url: "/.well-known/agent-skills/openbooks-verify/SKILL.md",
      digest: "sha256:" + createHash("sha256").update(bytes).digest("hex"),
    });
    expect(new TextDecoder().decode(bytes)).toContain("name: " + entry.name + "\ndescription: " + entry.description);
  });

  it("exposes only documentation reads through the API catalog and legacy plugin", async () => {
    const api = await openapi().json();
    expect(Object.keys(api.paths).sort()).toEqual(["/llms-full.txt", "/llms.txt"]);
    for (const path of Object.keys(api.paths)) expect(Object.keys(api.paths[path])).toEqual(["get"]);
    const spec = new URL("/openapi.json", siteUrl).href;
    const response = catalog();
    expect(response.headers.get("content-type")).toBe("application/linkset+json");
    expect((await response.json()).linkset[0]["service-desc"][0].href).toBe(spec);
    expect((await plugin().json()).api.url).toBe(spec);
  });

  it("serves the same three public resources through both directory URLs", async () => {
    const ard = await directory().json();
    expect(await alias().json()).toEqual(ard);
    expect(ard.host.identifier).toBe(siteUrl.hostname);
    expect(ard.entries.map((entry: { url: string }) => new URL(entry.url).pathname)).toEqual([
      "/.well-known/agent-skills/openbooks-verify/SKILL.md", "/llms.txt", "/openapi.json",
    ]);
  });
});
