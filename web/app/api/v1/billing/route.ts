import { readUsage, withApiRequestId } from "@/lib/server/api-v1";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return withApiRequestId(() => readUsage(req, true));
}
