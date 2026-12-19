import { createHash } from "node:crypto";
import { skillText, verificationSkill } from "@/lib/public-discovery";

export const dynamic = "force-static";

export function GET() {
  return Response.json({
    $schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
    skills: [{ ...verificationSkill, digest: "sha256:" + createHash("sha256").update(skillText).digest("hex") }],
  });
}
