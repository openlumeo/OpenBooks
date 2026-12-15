import { describe, expect, it, vi } from "vitest";

const runProcess = vi.hoisted(() => vi.fn());

vi.mock("../src/core/index.js", () => ({
  clearEngineCache: vi.fn(),
  EngineError: class EngineError extends Error {},
  findEngine: vi.fn(),
  runProcess,
}));

import { installEngine } from "../src/install-engine.js";

function failure(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

describe("installEngine python probe", () => {
  it("reports a non-ENOENT probe failure instead of claiming no interpreter exists", async () => {
    runProcess.mockRejectedValue(failure("EACCES", "permission denied"));

    const result = await installEngine({ python: "/opt/python", force: true });

    expect(result).toMatchObject({ status: "failed", detail: "Python probe failed: permission denied" });
  });

  it("treats a missing interpreter binary as no interpreter found", async () => {
    runProcess.mockRejectedValue(failure("ENOENT", "spawn python ENOENT"));

    const result = await installEngine({ python: "/opt/python", force: true });

    expect(result).toMatchObject({ status: "failed", detail: "no Python interpreter was found" });
  });
});
