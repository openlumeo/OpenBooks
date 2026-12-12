import Link from "next/link";
import type { PlaygroundTab } from "./playground-data";
import styles from "./product-suite.module.css";

type ProductId = Exclude<PlaygroundTab, "model">;

const workflows = {
  classify: {
    title: "How does Open Books recognise a file?",
    steps: [
      ["Read the format", "Identify a spreadsheet, bank export or PDF."],
      ["Match the layout", "Compare the file structure with known layouts."],
      ["Route the file", "Use the matching parser or return UNKNOWN_LAYOUT."],
    ],
  },
  extract: {
    title: "Where do the extracted figures come from?",
    steps: [
      ["Read the rows", "Find account details, dates, transactions and balances."],
      ["Keep the evidence", "Link amounts to the original text and row or page."],
      ["Check the totals", "Compare the computed balance with the printed one before releasing the file."],
    ],
  },
  split: {
    title: "What stays with each section?",
    steps: [
      ["Start with rows", "Use the transactions in a parsed file."],
      ["Set the size", "Choose the number of rows to keep together."],
      ["Export sections", "Download JSON with a source reference for each row."],
    ],
  },
  parse: {
    title: "How does Open Books rebuild a table?",
    steps: [
      ["Find the layout", "Identify headings and columns across pages."],
      ["Rebuild the rows", "Read dates and decimal amounts into consistent fields."],
      ["Return JSON", "Supported files that pass the checks use the openbooks.v1 schema."],
    ],
  },
} as const;

export function ProductSuite({ id, onSelect }: { id: ProductId; onSelect: (id: ProductId) => void }) {
  const workflow = workflows[id];
  return (
    <div className={styles.workflow}>
    <div className={styles.operations}>
      {(["parse", "extract", "split", "classify"] as const).map(operation => (
        <button key={operation} type="button" aria-pressed={operation === id}
          onClick={() => {
            onSelect(operation);
            document.getElementById("playground")?.scrollIntoView({ block: "start", behavior: "smooth" });
          }}>
          <strong>{operation}</strong>
          <span>{workflows[operation].steps[1][1]}</span>
        </button>
      ))}
    </div>
      <h3>{workflow.title}</h3>
      <ol>
        {workflow.steps.map(([title, body]) => (
          <li key={title}>
            <strong>{title}</strong>
            <p className="t-body-sm">{body}</p>
          </li>
        ))}
      </ol>
      <Link href="/docs/engine-api" className="lp-link">Read the API guide</Link>
    </div>
  );
}
