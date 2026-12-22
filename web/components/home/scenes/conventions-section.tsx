import { Section } from "@/components/site";
import { sceneClaims } from "./claims";
import { Arrow, Drawing, Reveal, Tick } from "./drawing";
import s from "./drawing.module.css";

const examples = [
  ["12,34,567.00", "1234567.00", "Lakh grouping"],
  ["4,500.00 Dr", "debit 4500.00", "Dr sets the direction"],
  ["(1,204.50)", "−1204.50", "Brackets indicate a negative"],
  ["13/04/26", "2026-04-13", "13 proves day-first"],
  ["12,345,67", "refused · PARSE_ERROR", "Invalid digit grouping"],
  ["03/04/26", "refused · AMBIGUOUS_DATE", "Choose day-first or month-first"],
];

function Conventions(compact: boolean) {
  return examples.map(([input, output, reason], i) => {
    const failed = i >= 4;
    return (
      <g key={input} transform={`translate(0 ${i * (compact ? 68 : 48)})`}>
        <rect x="1" y="8" width={compact ? 108 : 156} height="32" className={s.paper} />
        <text x={compact ? 55 : 79} y="28" textAnchor="middle">{input}</text>
        <Arrow x={compact ? 116 : 173} y={24} length={compact ? 20 : 42} />
        <Reveal delay={i * 180}>
          <Tick x={compact ? 151 : 239} y={24} failed={failed} />
          <text x={compact ? 164 : 255} y="28" className={failed ? s.fail : s.pass}>{output}</text>
          <text x={compact ? 2 : 670} y={compact ? 56 : 28} textAnchor={compact ? "start" : "end"} className={s.muted}>{reason}</text>
        </Reveal>
      </g>
    );
  });
}

export function ConventionsSection() {
  return (
    <Section id="conventions" title="Dates and amounts, read the way the file writes them" intro={sceneClaims.conventions}
      link={{ href: "/docs/bank-statements", label: "Bank statements" }}>
      <Drawing height={288} compactHeight={408}
        label="Synthetic examples show lakh grouping, a debit suffix, brackets and a date that proves day-first order. A malformed amount is refused. An isolated 03/04/26 returns AMBIGUOUS_DATE until you choose day-first or month-first.">
        {Conventions}
      </Drawing>
    </Section>
  );
}
