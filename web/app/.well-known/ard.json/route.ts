import { publicUrl, verificationSkill } from "@/lib/public-discovery";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-static";

export function GET() {
  return Response.json({
    specVersion: "0.91",
    host: {
      displayName: "Open Books by Lumeo",
      identifier: siteUrl.hostname,
      documentationUrl: publicUrl("/docs"),
      logoUrl: publicUrl("/brand/mark-black.png"),
    },
    entries: [
      {
        identifier: "urn:air:" + siteUrl.hostname + ":openbooks-verify",
        displayName: "Open Books verification skill",
        type: "text/markdown",
        url: publicUrl(verificationSkill.url),
        description: verificationSkill.description,
        tags: ["agent-skills", "verification"],
        capabilities: ["instructions"],
        representativeQueries: ["How do I verify a local statement with the Open Books MCP server?"],
      },
      {
        identifier: "urn:air:" + siteUrl.hostname + ":documentation",
        displayName: "Open Books documentation index",
        type: "text/plain",
        url: publicUrl("/llms.txt"),
        description: "Public guides for installation, supported formats and verification.",
        tags: ["documentation"],
        capabilities: ["read"],
        representativeQueries: ["Which document formats can Open Books read?"],
      },
      {
        identifier: "urn:air:" + siteUrl.hostname + ":openapi",
        displayName: "Open Books documentation API",
        type: "application/vnd.oai.openapi+json",
        url: publicUrl("/openapi.json"),
        description: "Read-only API for downloading the documentation index or full text.",
        tags: ["openapi", "documentation"],
        capabilities: ["read"],
        representativeQueries: ["How do I retrieve the complete public documentation?"],
      },
    ],
  });
}
