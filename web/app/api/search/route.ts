import { createFromSource } from "fumadocs-core/search/server";
import { docs } from "@/lib/docs";
import { limitOr429 } from "@/lib/server/limiter";

const { GET: search } = createFromSource(docs, { language: "english" });

export async function GET(req: Request) {
  const limited = await limitOr429(req, "searchRead");
  return limited ?? search(req);
}
