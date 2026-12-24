import { afterEach, describe, expect, it, vi } from "vitest";
import { fileProblem, runDemo, samples, stages } from "@/components/home/demo-data";
import { fixesFor } from "@/lib/stages";

afterEach(() => vi.unstubAllGlobals());

describe("homepage demo", () => {
  it("accepts exactly one supported, nonempty file strictly below the anonymous limit", () => {
    const limit = 4 * 1024 * 1024;
    const pdf = { name: "BANK.PDF", size: limit - 1 };
    expect(fileProblem([pdf])).toBeUndefined();
    expect(fileProblem([{ ...pdf, size: limit }])).toContain("too large");
    expect(fileProblem([{ ...pdf, size: 0 }])).toBeTruthy();
    expect(fileProblem([{ ...pdf, name: "bank.pdf.exe" }])).toBeTruthy();
    expect(fileProblem([pdf, pdf])).toBeTruthy();
  });

  it("asks a signed-out visitor to sign in before checking their own file", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "Unauthorized" }, { status: 401 })));
    const file = new File(["a,b"], "own.csv");
    await expect(runDemo(file, {}, new AbortController().signal, () => {})).rejects.toThrow("Sign in to check your own file");
  });

  it("recognises the engine's date-order recovery message", () => {
    expect(fixesFor("day/month order is ambiguous; declare --date-order dmy or mdy")).toEqual(["date_order"]);
  });

  it.each(samples)("fetches $id, submits only visible options and reads streamed events", async sample => {
    const refused = sample.id === "bad_bank_balance_break";
    const doc = refused ? { status: "refused", error: { code: "BALANCE_MISMATCH" } } : { status: "ok" };
    const request = vi.fn(async (path: string, options?: RequestInit) => {
      expect(path).toBe("/api/demo/" + sample.id);
      expect(JSON.parse(String(options?.body))).toEqual({ currency: "INR", date_order: "mdy" });
      const stream = stages.map(stage => "event: file.stage\ndata: " + JSON.stringify({ index: 0, stage }) + "\n\n");
      stream.push("event: file.done\ndata: " + JSON.stringify({ index: 0, doc }) + "\n\n");
      return new Response(stream.join(""));
    });
    vi.stubGlobal("fetch", request);
    const reported: string[] = [];
    const result = await runDemo(sample, { currency: "INR", date_order: "mdy" }, new AbortController().signal, step => reported.push(step));
    expect(result).toEqual(doc);
    expect(reported).toEqual(stages);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
