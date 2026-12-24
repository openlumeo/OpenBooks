import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { POST } from "@/app/api/demo/[sample]/route";

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const run = (sample: string, body = "{}") =>
  POST(new Request(`http://localhost/api/demo/${sample}`, { method: "POST", body }), { params: Promise.resolve({ sample }) });
const sent = () => fetchMock.mock.calls.at(-1)![1].body as FormData;

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url) =>
    url.endsWith("/v1/runs")
      ? new Response("event: run.done\ndata: {}\n\n", { headers: { "content-type": "text/event-stream" } })
      : new Response("a,b", { headers: { "content-type": "application/octet-stream", "content-disposition": 'attachment; filename="ok_tds.csv"' } }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe("POST /api/demo/[sample]", () => {
  it("runs a bundled sample with no session and forwards only the visible options", async () => {
    const res = await run("ok_tds", JSON.stringify({ currency: "INR", opening: "1.00", file_params: "x" }));
    expect(res.status).toBe(200);
    expect((sent().get("files") as File).name).toBe("ok_tds.csv");
    expect(JSON.parse(String(sent().get("params")))).toEqual({ currency: "INR", opening: "1.00" });
  });

  it("sends the same CSV the docs publish", async () => {
    await run("statement");
    const published = readFileSync("public/examples/statement.csv", "utf8").replace(/\r\n/g, "\n");
    expect(await (sent().get("files") as File).text()).toBe(published);
  });

  it("never lets the sample id reach another engine path", async () => {
    expect((await run("../runs")).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
