import { describe, expect, it } from "vitest";
import { readingKey, runReading } from "@/components/workspace/run-card/model-reading-request";

describe("runReading", () => {
  it("returns the value when the read succeeds", async () => {
    const outcome = await runReading(new AbortController(), async () => 42);
    expect(outcome).toEqual({ status: "ok", value: 42 });
  });

  it("reports a cancelled read when the request is aborted, not an error", async () => {
    const controller = new AbortController();
    const outcome = await runReading(controller, (signal) =>
      new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        controller.abort();
      }),
    );
    expect(outcome).toEqual({ status: "cancelled" });
  });

  it("reports the error message when the read fails without an abort", async () => {
    const outcome = await runReading(new AbortController(), async () => {
      throw new Error("engine offline");
    });
    expect(outcome).toEqual({ status: "failed", message: "engine offline" });
  });

  it("falls back to a generic message for non-Error failures", async () => {
    const outcome = await runReading(new AbortController(), async () => {
      throw "boom";
    });
    expect(outcome).toEqual({ status: "failed", message: "Could not read this file." });
  });
});

describe("readingKey", () => {
  it("is stable for the same file at the same position", () => {
    const a = new File(["x"], "statement.pdf", { lastModified: 10 });
    expect(readingKey(a, 0)).toBe(readingKey(a, 0));
  });

  it("changes when the file under the same run position changes", () => {
    const first = new File(["x"], "statement.pdf", { lastModified: 10 });
    const second = new File(["yy"], "other.pdf", { lastModified: 20 });
    expect(readingKey(first, 0)).not.toBe(readingKey(second, 0));
  });

  it("changes when the run position changes", () => {
    const a = new File(["x"], "statement.pdf", { lastModified: 10 });
    expect(readingKey(a, 0)).not.toBe(readingKey(a, 1));
  });
});
