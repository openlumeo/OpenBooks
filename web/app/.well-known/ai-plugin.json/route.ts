import { publicUrl } from "@/lib/public-discovery";

export const dynamic = "force-static";

export function GET() {
  return Response.json({
    schema_version: "v1",
    name_for_human: "Open Books documentation",
    name_for_model: "openbooks_docs",
    description_for_human: "Read public guides for verifying financial documents with Open Books.",
    description_for_model: "Retrieve the public documentation index or complete text. No document uploads, account access or verification operations are available here.",
    auth: { type: "none" },
    api: { type: "openapi", url: publicUrl("/openapi.json"), is_user_authenticated: false },
    logo_url: publicUrl("/brand/mark-black.png"),
    legal_info_url: publicUrl("/docs/data-handling"),
  });
}
