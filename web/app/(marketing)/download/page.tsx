import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { ButtonLink, CodeTabs, FinalCta, KVList, Section, SitePage, SpecCards } from "@/components/site";
import { CHECK_PROMPT, KIT_HREF, STDIO_ARGS, STDIO_COMMAND } from "@/components/onboard/onboard-data";
import { pageMetadata } from "@/lib/site";

const page = {
  path: "/download",
  title: "Download the Open Books agent kit",
  description: "Download Open Books MCP client configurations, verification skills and synthetic bank statements to test your setup and run the benchmark locally.",
};
export const metadata = pageMetadata(page);

const archiveName = path.basename(KIT_HREF);
const archivePath = path.join(process.cwd(), "public", KIT_HREF);

async function loadChecksum() {
  try {
    const hash = await readFile(archivePath + ".sha256", "utf8");
    return hash.match(/^([a-f0-9]{64})(?:\s|$)/i)?.[1];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export default async function DownloadPage() {
  const [{ size }, digest] = await Promise.all([stat(archivePath), loadChecksum()]);
  return (
    <SitePage
      {...page}
      type="WebPage"
      title="Agent kit"

      intro={<ButtonLink href={KIT_HREF} download>Download ZIP</ButtonLink>}
    >
      <Section id="archive" title="Verify the download" intro={digest ? <>Compare the published digest with the output of <code>sha256sum {archiveName}</code>.</> : "The checksum for this build is not published yet."}>
        <SpecCards columns={1} cards={[{
          title: <code>{archiveName}</code>,
          rows: [
            { key: "Size", value: size.toLocaleString("en-US") + " bytes" },
            ...(digest ? [{ key: "SHA-256", value: digest }] : []),
          ],
        }]} />
      </Section>
      <Section id="contents" title="What’s inside" intro={<>Extract the archive and open the <code>harness</code> folder to find these files.</>}>
        <KVList size="md" rows={[
          { key: <code>clients/</code>, value: "MCP configs and setup commands", mono: false },
          { key: <code>skills/</code>, value: "Verification, benchmarking, OCR and custom workflows", mono: false },
          { key: <code>samples/</code>, value: "Synthetic balanced and tampered CSVs and a CAMT.053 file", mono: false },
          { key: <code>bench/</code>, value: "Local benchmark runner and scoring tools", mono: false },
          { key: <code>ui/</code>, value: "Local verification workspace", mono: false },
        ]} />
      </Section>
      <Section id="quickstart" title="Quickstart" intro="Check for Node.js 20 or newer, add the server in your terminal, then restart your client and paste the doctor prompt.">
        <CodeTabs label="Agent kit quickstart" tabs={[
          { id: "node", label: "Check Node.js", language: "bash", code: "node --version" },
          { id: "add", label: "Add to Claude Code", language: "bash", code: "claude mcp add openbooks -- " + [STDIO_COMMAND, ...STDIO_ARGS].join(" ") },
          { id: "doctor", label: "Check in chat", language: "text", code: CHECK_PROMPT },
        ]} />
      </Section>
      <FinalCta lead="Using another agent?" rest="Choose the setup for your client." primary={{ href: "/get-started", label: "Read the setup guide" }} />
    </SitePage>
  );
}
