import { markdown, skillText } from "@/lib/public-discovery";

export const dynamic = "force-static";

export function GET() {
  return markdown(skillText);
}
