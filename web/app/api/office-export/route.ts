import { getAuth } from "@/lib/auth/server";
import { MAX_FILE_BYTES, rejectNonMultipart, rejectOversize } from "@/lib/guards";
import { NO_STORE_HEADERS } from "@/lib/http";
import { proxyUpload } from "@/lib/server/engine";
import { limitOr429 } from "@/lib/server/limiter";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { data: session } = await getAuth().getSession();
  if (!session?.user) return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  const limited = await limitOr429(req, "runs");
  if (limited) return limited;
  const invalid = rejectNonMultipart(req.headers.get("content-type") ?? "")
    ?? rejectOversize(req, MAX_FILE_BYTES + 8 * 1024 * 1024 + 1024);
  if (invalid) return invalid;
  return proxyUpload(req, "/v1/office-export", NO_STORE_HEADERS);
}
