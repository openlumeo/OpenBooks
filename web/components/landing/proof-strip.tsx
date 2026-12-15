import Image from "next/image";
import styles from "./proof-strip.module.css";

const agents = [
  ["Claude Code", "claude"],
  ["Codex", "codex"],
  ["Cursor", "cursor", true],
  ["Gemini CLI", "gemini-cli"],
  ["Cline", "cline", true],
  ["Goose", "goose", true],
  ["OpenCode", "opencode", true],
  ["Claude Desktop", "claude-desktop"],
] as const;

export function ProofStrip() {
  return (
    <section id="proof" aria-label="Works with the agents you already use" className={styles.strip}>
      <p className={styles.label}>Works with the agents you already use</p>
      <div className={styles.marquee}>
        {[0, 1].map((copy) => (
          <ul className={styles.track} key={copy} aria-hidden={copy === 1}>
            {agents.map(([name, logo, mono]) => (
              <li key={name}>
                <Image src={logo === "gemini-cli" ? "/brand/agents/gemini.svg" : `/brand/agents/${logo}.png`} alt="" width={25} height={25} unoptimized
                  className={mono ? styles.mono : undefined} />
                {name}
              </li>
            ))}
          </ul>
        ))}
      </div>
    </section>
  );
}
