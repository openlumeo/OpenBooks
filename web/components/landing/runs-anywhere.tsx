import Link from "next/link";
import { FirmCall } from "./firm-call";
import { Section } from "./section";
import sectionStyles from "./section.module.css";
import styles from "./runs-anywhere.module.css";

const cards: { title: string; rows: { term: string; value: string }[]; link: string; href: string }[] = [
  {
    title: "Hosted workspace",
    rows: [
      { term: "Where", value: "books.openlumeo.com" },
      { term: "Install", value: "None" },
      { term: "Best for", value: "Trying a file" },
    ],
    link: "Open workspace",
    href: "/app",
  },
  {
    title: "npm CLI and MCP",
    rows: [
      { term: "Where", value: "Your machine" },
      { term: "Needs", value: "Node.js 20+, Python 3.11+" },
      { term: "Best for", value: "Agents and scripts" },
    ],
    link: "npm quickstart",
    href: "/docs/npm-cli-quickstart",
  },
  {
    title: "Python package",
    rows: [
      { term: "Where", value: "Your process" },
      { term: "Needs", value: "Python 3.11+" },
      { term: "Best for", value: "Data pipelines" },
    ],
    link: "Python guide",
    href: "/docs/python",
  },
  {
    title: "Self-hosted HTTP API",
    rows: [
      { term: "Where", value: "Your network" },
      { term: "Needs", value: "Python 3.11+" },
      { term: "Best for", value: "App backends" },
    ],
    link: "HTTP API",
    href: "/docs/engine-api",
  },
];

export function RunsAnywhere() {
  return (
    <Section id="runs-anywhere" heading="Choose where your files are processed.">
      <p className={`t-lede ${sectionStyles.lede}`}>
        CA firms, CPA firms and fintech teams can book a walkthrough with Lumeo. Bring a sample document and we’ll plan deployment in your VPC or on-premises.
      </p>
      <FirmCall className="btn btn-primary-landing" />
      <ul className={styles.grid}>
        {cards.map((card) => (
          <li key={card.title} className={`lp-glass ${styles.card}`}>
            <h3 className="t-card-title">{card.title}</h3>
            <dl>
              {card.rows.map((row) => (
                <div key={row.term}>
                  <dt>{row.term}</dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
            </dl>
            <Link className="lp-link" href={card.href}>
              {card.link} →
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
