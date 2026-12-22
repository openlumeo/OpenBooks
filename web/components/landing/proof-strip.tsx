import Image from "next/image";
import { DownloadStat } from "./download-stat";
import styles from "./proof-strip.module.css";

const agents = [
  ["Claude Code", "claude", false],
  ["Codex", "codex", false],
  ["Cursor", "cursor", true],
  ["Gemini CLI", "gemini-cli", false],
  ["Cline", "cline", true],
  ["Goose", "goose", true],
  ["OpenCode", "opencode", true],
  ["Claude Desktop", "claude-desktop", false],
] as const;

export function ProofStrip() {
  return (
    <section id="proof" aria-label="Adoption and supported agents" className={styles.strip}>
      <ul className={styles.stats}>
        <li>
          <DownloadStat />
        </li>
        <li>
          <a href="https://github.com/openlumeo/OpenBooks" className={styles.statLink} target="_blank" rel="noopener noreferrer">
            <strong>Apache-2.0</strong> open source
          </a>
        </li>
        <li>
          <span>
            <strong>MCP server</strong> for your agent
          </span>
        </li>
      </ul>
      <p className={styles.label}>Works with the agents you already use</p>
      <div className={styles.marquee}>
        {[0, 1].map((copy) => (
          <ul className={styles.track} key={copy} aria-hidden={copy === 1 ? true : undefined}>
            {agents.map(([name, logo, mono]) => (
              <li key={name}>
                <Image
                  src={`/brand/agents/${logo}.png`}
                  alt=""
                  width={22}
                  height={22}
                  unoptimized
                  className={mono ? styles.mono : undefined}
                />
                {name}
              </li>
            ))}
          </ul>
        ))}
      </div>
    </section>
  );
}
