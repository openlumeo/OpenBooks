import { getAuth } from "@/lib/auth/server";
import { rejectNonMultipart, rejectOversize, MAX_UPLOAD_BYTES } from "@/lib/guards";
import { NO_STORE_HEADERS } from "@/lib/http";
import { proxyJobStatus, proxyUpload } from "@/lib/server/engine";
import { limitOr429 } from "@/lib/server/limiter";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { data: session } = await getAuth().getSession();
  if (!session?.user) return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  return proxyJobStatus(req, "/v1/runs");
}

export async function POST(req: Request) {
  const { data: session } = await getAuth().getSession();
  if (!session?.user) return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  const limited = await limitOr429(req, "runs");
  if (limited) return limited;
  const notMultipart = rejectNonMultipart(req.headers.get("content-type") ?? "");
  if (notMultipart) return notMultipart;
  const tooBig = rejectOversize(req, MAX_UPLOAD_BYTES);
  if (tooBig) return tooBig;
  return proxyUpload(req, "/v1/runs", { ...NO_STORE_HEADERS, "x-accel-buffering": "no" });
}
