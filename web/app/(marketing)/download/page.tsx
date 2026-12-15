import type { Metadata } from "next";
import Link from "next/link";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import styles from "@/components/onboard/onboard.module.css";
import { StructuredData } from "@/components/structured-data";
import { pageMetadata, siteUrl } from "@/lib/site";

const title = "Download the Open Books agent kit";
const description =
  "Download the free Open Books agent kit: MCP client configs, verification skills, sample statements and a local benchmark for Claude, Cursor, VS Code and Codex.";
const archiveName = "openbooks-harness.zip";
const downloadsDir = path.join(process.cwd(), "public", "downloads");

export const metadata: Metadata = pageMetadata({ title, description, path: "/download" });

type KitChecksum = { digest: string; bytes: number };

async function loadKitChecksum(): Promise<KitChecksum | null> {
  const archivePath = path.join(downloadsDir, archiveName);
  try {
    const checksumFile = await readFile(`${archivePath}.sha256`, "utf-8");
    const digest = checksumFile.trim().split(/\s+/)[0];
    if (!digest) return null;
    const { size } = await stat(archivePath);
    return { digest, bytes: size };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

const checksum = await loadKitChecksum();

const steps = [
  "Install Node.js 20 or newer.",
  "Add the Open Books server to your client. For Claude Code, run `claude mcp add openbooks -- npx -y -p @lumeo_hq/openbooks openbooks-mcp`. Other clients use the config files in the kit's clients/ folder.",
  "Ask the agent to run the doctor check. It confirms the engine version and runs a built-in proof.",
];

export default function DownloadPage() {
  return (
    <main id="content" className={styles.page}>
      <StructuredData data={{
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: title,
        description,
        url: new URL("/download", siteUrl).href,
        isPartOf: { "@id": siteUrl.href + "#website" },
      }} />
      <h1 className={styles.heading}>{title}</h1>
      <p>
        The agent kit is a free folder with MCP client configs, verification skills, sample statements and a local
        benchmark. Download it, then follow the three steps below to connect Open Books to your AI client.
      </p>
      <a className={styles.quickPrimary} href={`/downloads/${archiveName}`} download>
        Download {archiveName}
      </a>
      {checksum ? (
        <dl className={styles.note}>
          <dt>SHA-256</dt>
          <dd>
            <code className={styles.code}>{checksum.digest}</code>
          </dd>
          <dt>Size</dt>
          <dd>
            {checksum.bytes.toLocaleString("en-US")} bytes. Check the download with{" "}
            <code className={styles.code}>sha256sum {archiveName}</code>.
          </dd>
        </dl>
      ) : (
        <p className={styles.note}>The checksum for this build is not published yet.</p>
      )}
      <section aria-labelledby="quickstart-heading">
        <h2 id="quickstart-heading">Quickstart</h2>
        <ol>
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>
      <p>
        <Link className={styles.linkButton} href="/get-started">
          Connect your agent step by step
        </Link>
      </p>
    </main>
  );
}
