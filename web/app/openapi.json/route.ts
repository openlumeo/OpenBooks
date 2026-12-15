import { publicUrl } from "@/lib/public-discovery";

export const dynamic = "force-static";

function readText(operationId: string, summary: string) {
  return {
    get: {
      operationId, summary,
      responses: {
        "200": {
          description: summary,
          content: { "text/plain": { schema: { type: "string" } } },
        },
      },
    },
  };
}

export function GET() {
  return Response.json({
    openapi: "3.1.0",
    info: {
      title: "Open Books public documentation",
      description: "Read public documentation only. These endpoints cannot receive files or process statements.",
      version: "1.0.0",
    },
    servers: [{ url: publicUrl("/") }],
    paths: {
      "/llms.txt": readText("getDocumentationIndex", "Read the Open Books documentation index"),
      "/llms-full.txt": readText("getDocumentation", "Read the complete public Open Books documentation"),
    },
  }, { headers: { "Content-Type": "application/vnd.oai.openapi+json" } });
}
