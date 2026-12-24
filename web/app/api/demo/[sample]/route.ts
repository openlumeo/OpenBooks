import { readSmallJson } from "@/lib/guards";
import { jsonError, NO_STORE_HEADERS } from "@/lib/http";
import { engineDown, engineFetch, relay } from "@/lib/server/engine";
import { limitOr429 } from "@/lib/server/limiter";

export const dynamic = "force-dynamic";

const SAMPLE_ID = /^[a-z0-9_]{1,80}$/;
const DOCS_CSV = `Date,Description,Debit,Credit,Balance
01/01/2026,Opening Balance,,,1000.00
02/01/2026,Sample payment,100.00,,900.00
03/01/2026,Sample deposit,,50.00,950.00
`;
const PARAMS = ["currency", "date_order", "opening"];

const unavailable = () =>
  jsonError(404, "sample_unavailable", "Sample unavailable. Choose another sample or upload a file.", NO_STORE_HEADERS);

export async function POST(req: Request, ctx: { params: Promise<{ sample: string }> }) {
  const { sample } = await ctx.params;
  if (!SAMPLE_ID.test(sample)) return unavailable();
  const limited = await limitOr429(req, "demo");
  if (limited) return limited;
  let body: unknown;
  try {
    body = await readSmallJson(req, 1024);
  } catch {
    return jsonError(400, "bad_request", "Invalid sample options.", NO_STORE_HEADERS);
  }
  const params = Object.fromEntries(
    Object.entries(body ?? {}).filter(([name, value]) => PARAMS.includes(name) && typeof value === "string"),
  );

  try {
    let file = new File([DOCS_CSV], "statement.csv");
    if (sample !== "statement") {
      const source = await engineFetch(`/v1/samples/${sample}`, { cache: "no-store", signal: req.signal });
      if (source.status === 404) return unavailable();
      const name = /filename="([^"]+)"/.exec(source.headers.get("content-disposition") ?? "")?.[1];
      if (!source.ok || !name) return engineDown();
      file = new File([await source.blob()], name);
    }
    const form = new FormData();
    form.append("files", file, file.name);
    form.append("params", JSON.stringify(params));
    const run = await engineFetch("/v1/runs", { method: "POST", body: form, signal: req.signal });
    return relay(run, { ...NO_STORE_HEADERS, "x-accel-buffering": "no" });
  } catch {
    if (req.signal.aborted) return new Response(null, { status: 499 });
    return engineDown();
  }
}
