import { Section } from "@/components/site";
import { sceneClaims } from "./claims";
import { Drawing, Reveal, Tick } from "./drawing";
import s from "./drawing.module.css";

const assertions = [
  ["opening + sum(txns) = closing", "expected 5100.40  ·  computed 5100.40"],
  ["running balances", "5 of 5 rows tie"],
  ["stated closing = last running balance", "5100.40 = 5100.40"],
];

function Checks(compact: boolean) {
  const width = compact ? 344 : 672;
  const step = compact ? 64 : 46;
  const end = 124 + step * assertions.length;
  return (
    <>
      <text className={s.muted} x="2" y="14">Synthetic statement · printed opening 1000.00</text>
      <text x="2" y="47" fontSize={compact ? 14 : 20}>1000.00 + 6857.26 − 2756.86 = <tspan className={s.pass}>5100.40</tspan></text>
      <path d={`M0 68h${width}`} className={s.rule} />
      <text x="2" y="95">assertions [</text>
      <text x={width - 2} textAnchor="end" className={s.pass} y="95">independent: true</text>
      {assertions.map(([rule, value], i) => (
        <g key={rule} transform={`translate(0 ${124 + i * step})`}>
          <Reveal delay={i * 350}>
            <text x="20">{rule}</text>
            <text x={compact ? 20 : 370} y={compact ? 21 : 0} className={s.muted}>{value}</text>
            <Tick x={width - 12} y={-4} />
            <path className={s.rule} d={`M20 ${step - 24}H${width}`} />
          </Reveal>
        </g>
      ))}
      <text x="2" y={end}>]</text>
      <Reveal delay={1050}>
        <text x={width - 2} y={end} className={s.pass} textAnchor="end">status: ok</text>
      </Reveal>
      <g transform={`translate(1 ${end + 28})`}>
        <Reveal delay={1600}>
          <rect width={width - 2} height={compact ? 86 : 65} className={s.error} />
          <text x="14" y="25">Change one paisa</text>
          <text x="14" y="47">computed 5100.41</text>
          <Tick x={136} y={43} failed />
          <text x={compact ? 14 : width - 16} y={compact ? 69 : 39} className={s.fail} textAnchor={compact ? "start" : "end"}>
            refused · BALANCE_MISMATCH
          </text>
        </Reveal>
      </g>
      <text x="2" y={end + (compact ? 144 : 123)} className={s.muted}>Settlements check gross − fees − tax = net</text>
    </>
  );
}

export function ChecksSection() {
  return (
    <Section id="checks" title="Released only when the numbers add up" intro={sceneClaims.checks}
      link={{ href: "/docs/how-verification-works", label: "How verification works" }}>
      <Drawing height={392} compactHeight={468}
        label="On a synthetic statement, the printed opening plus movements equals 5100.40. All five running balances tie and the stated closing matches. Changing one paisa produces 5100.41 and a BALANCE_MISMATCH refusal.">
        {Checks}
      </Drawing>
    </Section>
  );
}
