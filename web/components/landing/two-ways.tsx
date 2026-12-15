import Link from "next/link";
import { SdkTabs } from "./sdk-tabs";
import styles from "./two-ways.module.css";

type Row = { term: string; value: string; command?: boolean };

const cards: { title: string; rows: Row[] }[] = [
  {
    title: "npm",
    rows: [
      { term: "Install", value: "npm install -g @lumeo_hq/openbooks", command: true },
      { term: "Runtime", value: "Node.js 20+, Python 3.11+" },
      { term: "License", value: "Apache-2.0" },
    ],
  },
  {
    title: "MCP",
    rows: [
      { term: "Run", value: "npx -y -p @lumeo_hq/openbooks openbooks-mcp", command: true },
      { term: "Runtime", value: "Node.js 20+, Python 3.11+" },
      {
        term: "Add to Claude Code",
        value: "claude mcp add openbooks -- npx -y -p @lumeo_hq/openbooks openbooks-mcp",
        command: true,
      },
    ],
  },
];

export function TwoWays() {
  return (
    <section id="sdk" aria-labelledby="sdk-title" className={styles.layout}>
      <div className={styles.cards}>
        <h3 id="sdk-title">Use Open Books in your app or agent.</h3>
        <Link className="lp-link" href="/docs">Read the docs →</Link>
        {cards.map((card) => (
          <article key={card.title} className={`lp-glass ${styles.card}`}>
            <h4 className="t-card-title">{card.title}</h4>
            <dl className={styles.rows}>
              {card.rows.map((row) => (
                <div key={row.term}>
                  <dt>{row.term}</dt>
                  <dd>{row.command ? <code>{row.value}</code> : row.value}</dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
      </div>
      <div className={styles.examples}><SdkTabs /></div>
    </section>
  );
}
