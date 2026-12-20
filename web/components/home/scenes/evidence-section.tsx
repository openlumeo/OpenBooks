import type { CSSProperties } from "react";
import { Section } from "@/components/site";
import { sceneClaims } from "./claims";
import { Drawing, Reveal } from "./drawing";
import s from "./drawing.module.css";

const transactions = [
  ["13 Apr", "Transfer", "12,34,567.00 Dr"],
  ["14 Apr", "Deposit", "14,000.00 Cr"],
  ["16 Apr", "Rent", "18,500.00 Dr"],
  ["19 Apr", "Interest", "749.38 Cr"],
  ["21 Apr", "Transfer", "2,749.20 Dr"],
];

function Source(compact: boolean) {
  const width = compact ? 340 : 382;
  const rowWidth = width - 32;
  return (
    <>
      <g transform="translate(2 2)">
        <rect className={s.paper} width={width} height="420" />
        <text className={s.title} x="22" y="35">Bank statement</text>
        <text className={s.muted} x={width - 22} y="35" textAnchor="end">page 1</text>
        <text className={s.muted} x="22" y="57">April 2026 · synthetic data</text>
        <path className={s.rule} d={`M16 86h${rowWidth}M16 125h${rowWidth}`} />
        <g className={s.muted}>
          <text x="24" y="110">Date</text>
          <text x="96" y="110">Details</text>
          <text x={width - 24} y="110" textAnchor="end">Amount (INR)</text>
        </g>
        <g transform="translate(16 132)" style={{ "--distance": `${rowWidth}px` } as CSSProperties}>
          <rect width={rowWidth} height="40" className={s.highlight} fill="var(--site-accent-tint)" />
          <rect width={rowWidth} height="40" stroke="var(--accent)" fill="none" />
          <path d="M0 0V40" className={s.scan} stroke="var(--accent)" strokeWidth="2" />
        </g>
        {transactions.map(([date, description, amount], i) => (
          <g key={date} transform={`translate(0 ${156 + i * 44})`} className={i ? s.muted : s.pass}>
            <text x="24">{date}</text>
            <text x="96">{description}</text>
            <text x={width - 24} textAnchor="end">{amount}</text>
            {i > 0 && <path d={`M16 20h${rowWidth}`} className={s.rule} />}
          </g>
        ))}
        <path className={s.wire} strokeDasharray="3 4" d={`M16 378h${rowWidth}`} />
        <text x="22" y="400" className={s.muted}>Statement excerpt</text>
      </g>
      <path stroke="var(--accent)" fill="none" d={compact ? "M326 154H343V442H172V460" : "M368 154H423"} />
      <circle cx={width - 14} cy="154" r="3" fill="var(--accent)" />
      <g transform={compact ? "translate(16 460)" : "translate(423 83)"}>
        <Reveal delay={650}>
          <path d="M0 0H245" stroke="var(--accent)" />
          <text y="29" className={s.pass}>txn-00001</text>
          <text y="56">page 1 · row 7</text>
          <text y="86"><tspan className={s.muted}>raw </tspan>&quot;12,34,567.00 Dr&quot;</text>
          <text y="116"><tspan className={s.muted}>method </tspan>text_layer</text>
        </Reveal>
        <Reveal delay={1100}>
          <path className={s.rule} d="M0 143H245" />
          {[0, 1, 2, 3, 4].map(i => (
            <rect key={i} x={i * 50} y="171" width="45" height="6" fill={i < 3 ? "var(--accent)" : "var(--site-rule)"} />
          ))}
          <text y="207">3 of 5 fields linked to source</text>
          <text y="230" className={s.muted}>2 carry no evidence entry</text>
        </Reveal>
      </g>
    </>
  );
}

export function EvidenceSection() {
  return (
    <Section id="evidence" title="Review a figure by looking at the original" intro={sceneClaims.evidence}
      link={{ href: "/docs/pdf-and-ocr", label: "PDFs and OCR" }}>
      <Drawing height={426} compactHeight={704}
        label="The first transaction in a synthetic statement links to page 1, row 7. The PDF text layer reads 12,34,567.00 Dr. Three of five fields link to a source. Two have no evidence entry.">
        {Source}
      </Drawing>
    </Section>
  );
}
