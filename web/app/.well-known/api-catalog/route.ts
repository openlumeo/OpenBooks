import { publicUrl } from "@/lib/public-discovery";

export const dynamic = "force-static";

export function GET() {
  return Response.json({
    linkset: [{
      anchor: publicUrl("/"),
      "service-desc": [{ href: publicUrl("/openapi.json"), type: "application/vnd.oai.openapi+json" }],
      "service-doc": [{ href: publicUrl("/docs"), type: "text/html" }],
    }],
  }, { headers: { "Content-Type": "application/linkset+json" } });
}
