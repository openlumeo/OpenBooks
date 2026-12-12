"use client";

import { useState } from "react";
import { ChartNoAxesCombined, FileSearch, ScanLine, Blocks, Files, Languages } from "lucide-react";
import { Section } from "./section";
import styles from "./finance-industry.module.css";

const tools = [
  { title: "Financial tables", icon: ChartNoAxesCombined, href: "#output", body: "Extract transaction rows and compare their sum with the balance printed on the statement.", detail: "1,000 + 1,698.81 = 2,698.81" },
  { title: "Numeric citations", icon: FileSearch, href: "#output", body: "Follow a figure back to the page, row and raw text that support it.", detail: "2,226.70 → page 1 · row 1" },
  { title: "OCR for scans", icon: ScanLine, href: "#ocr", body: "Read text from scanned statements and recover the position of each amount.", detail: "scan → text → coordinates" },
  { title: "Sections for retrieval", icon: Blocks, href: "#playground", body: "Split parsed rows into JSON sections with source references for a search index or RAG pipeline.", detail: "[01–05]   [06–10]   [11–15]" },
  { title: "One financial schema", icon: Files, href: "/docs/supported-formats-and-limits", body: "Bring supported bank exports, tax forms and settlement reports into openbooks.v1.", detail: "CSV + PDF + XLSX → JSON" },
  { title: "Multilingual recognition", icon: Languages, href: "#ocr", body: "Route different scripts through OCR before checking the document layout.", detail: "Saldo · solde · saldo" },
];

const problems = [
  ["Close work starts with rekeying", "Statements, invoices and exports arrive in different layouts. Staff spend review time moving figures into the right place."],
  ["Exceptions hide in the detail", "A total can look plausible while a line is missing, duplicated or assigned to the wrong period."],
  ["Every answer needs its source", "When a client or reviewer asks where a number came from, teams need the original page and row at hand."],
];

const useCases = [
  { label: "CA firms", title: "Get client books ready for review", tasks: ["Turn bank PDFs into dated transaction rows", "Flag statement totals that do not reconcile", "Trace an expense to its source page and line"] },
  { label: "CPA firms", title: "Prepare source documents for tax work", tasks: ["Extract amounts from tax forms and statements", "Normalize values across client document formats", "Keep each reported figure linked to its source"] },
  { label: "Bookkeeping", title: "Move recurring data entry into review", tasks: ["Parse monthly bank and card statements", "Separate credits, debits and opening balances", "Find missing or duplicate rows before posting"] },
];

const ledger = ["01   1000.00   OPEN", "02   4120.00   CR", "03   2737.26   CR", "04   1806.40   DR", "05    950.46   DR", "06   5100.40   CLOSE"];

export function FinanceIndustry() {
  const [active, setActive] = useState(0);
  const current = useCases[active] ?? useCases[0]!;
  return (
    <Section id="finance" heading="Review exceptions faster.">
      <div className={styles.manifesto}>
        <div className={styles.manifestoCopy}>
          <p className="t-lede">Find missing rows, check totals and answer client questions with the original statement in hand.</p>
          <div className={styles.problems}>
            {problems.map(([title, body], i) => <article className={styles.problem} key={title}><span className={styles.number} aria-hidden="true">0{i + 1}</span><div><h3>{title}</h3><p>{body}</p></div></article>)}
          </div>
        </div>
        <div className={styles.ledgerArt} role="img" aria-label="Isometric stack of ledger sheets with checked transaction rows">
          <div className={styles.ledgerGlow} />
          {[0, 1, 2].map((sheet) => <div className={`${styles.sheet} ${styles[`sheet${sheet}`]}`} key={sheet}>
            <div className={styles.sheetHead}><b>ACCOUNT ACTIVITY</b><span>APR 2026</span></div>
            {ledger.slice(sheet, sheet + 4).map((row, i) => <div className={styles.ledgerRow} key={row}><i>{String(i + 1).padStart(2, "0")}</i><span>{row.split("   ")[1]}</span><span>{row.split("   ")[2]}</span><em>{i === 2 ? "✓" : ""}</em></div>)}
            <div className={styles.sheetFoot}>OPENBOOKS · SOURCE VERIFIED</div>
          </div>)}
        </div>
      </div>
      <div className={styles.useCases}>
        <p className={styles.useEyebrow}>Practical use cases</p>
        <div className={styles.tabList} role="tablist" aria-label="Accounting team use cases">
          {useCases.map((item, i) => <button key={item.label} id={`finance-tab-${i}`} role="tab" aria-selected={active === i} aria-controls="finance-panel" tabIndex={active === i ? 0 : -1} onClick={() => setActive(i)} onKeyDown={(e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); const next = (active + (e.key === "ArrowRight" ? 1 : 2)) % 3; setActive(next); document.getElementById(`finance-tab-${next}`)?.focus(); } }}>{item.label}</button>)}
        </div>
        <div className={styles.tabPanel} role="tabpanel" id="finance-panel" aria-labelledby={`finance-tab-${active}`}>
          <h3>{current.title}</h3><ul>{current.tasks.map(task => <li key={task}>{task}</li>)}</ul>
        </div>
      </div>
      <div className={styles.approach}><div className={styles.grid}>
        {tools.map(({ title, href, icon: Icon, body, detail }) => <a key={title} href={href} className={styles.tile}><div className={styles.visual} aria-hidden="true"><Icon size={24} strokeWidth={1.5} /><div className={styles.signal}>{[0, 1, 2, 3, 4].map(step => <i key={step} />)}</div><span>{detail}</span></div><h3 className="t-card-title">{title} <span aria-hidden="true">↗</span></h3><p className="t-body-sm">{body}</p></a>)}
      </div></div>
    </Section>
  );
}
