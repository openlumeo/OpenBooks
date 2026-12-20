import { RunView } from "@/components/workspace/turns";
import type { RunTurn } from "@/lib/types";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import Workspace from "@/app/app/page";
import Settings from "@/app/app/settings/api/page";

vi.mock("@/lib/auth/client", () => ({
  authClient: { useSession: () => ({ data: { user: { name: "Sample user" } } }) },
}));
vi.mock("@/lib/workspace/use-workspace", () => ({
  useWorkspace: () => ({
    loaded: true,
    threads: [],
    engine: { status: "up" },
    formats: { allowed_extensions: [".pdf", ".xlsx", ".csv"], max_bytes: 5242880 },
    samples: [{ featured: true, expect_status: "ok", label: "Sample statement" }],
  }),
}));

it("keeps the empty workspace branded and exposes document actions before hydration", () => {
  const html = renderToStaticMarkup(createElement(Workspace));
  expect(html.replace(/<[^>]+>/g, "")).toContain("Verify a document");
  expect(html).not.toMatch(/paper-word|ridgeline|<canvas/);
  expect(html).toContain("Attach files");
  expect(html).toContain("Try a sample");
  expect(html).toContain('href="/app/settings/api"');
});

it("keeps a direct route back to the workspace and an accessible API settings title", () => {
  const html = renderToStaticMarkup(createElement(Settings));
  expect(html).toContain('href="/app"');
  expect(html).toContain("<h1>API keys and usage</h1>");
  expect(html).toContain('href="/docs/http-api"');
});

it("uses the next verification step while running and retires progress when interrupted", () => {
  const run: RunTurn = {
    id: "sample", kind: "run", at: 1, sourceTurnId: "source", state: "running",
    files: [{ index: 0, name: "sample.csv", size: 900, stages: ["detect"], state: "running", params: {} }],
  };
  const render = () => renderToStaticMarkup(createElement(RunView, {
    turn: run, recoveryDisabled: false, onRerun: vi.fn(), onStop: vi.fn(), onAttach: vi.fn(),
  }));
  const active = render();
  expect(active).toContain('data-working="true"');
  expect(active).toContain("Reading entries");
  run.state = "error";
  run.files[0]!.state = "interrupted";
  const stopped = render();
  expect(stopped).toContain('data-working="false"');
  expect(stopped).not.toContain("Reading entries");
});
