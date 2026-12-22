import { Section } from "@/components/site";
import { sceneClaims } from "./claims";
import { Arrow, Drawing, Reveal } from "./drawing";
import s from "./drawing.module.css";

const steps = [
  ["Guard", "type, size", "readable"],
  ["Detect", "layout", "registry"],
  ["Parse", "rules"],
  ["Normalise", "Decimal", "ISO dates"],
  ["Prove gate", "≥1 independent", "check"],
];

function Architecture(compact: boolean) {
  const gateX = compact ? 84 : 610;
  const gateY = compact ? 406 : 196;
  return (
    <>
      <g transform={compact ? "translate(177 2)" : "translate(2 2)"}>
        <rect width={compact ? 165 : 224} height="94" fill="var(--lav-soft)" stroke="var(--accent-2)" />
        <text x="12" y="24" fill="var(--accent-2)" className={s.title}>RoleNet · optional</text>
        <text x="12" y="44">column role</text>
        <text x="12" y="62">value type</text>
        <text x="12" y="80">abstains if unsure</text>
      </g>
      {compact ? (
        <>
          <Arrow x={260} y={96} length={24} down />
          <path className={s.wire} d="M260 108H174V276H181M177 272l4 4-4 4" />
          <Arrow x={260} y={305} length={30} down />
          <path className={s.wire} d="M260 377V410H166M170 406l-4 4 4 4" />
        </>
      ) : (
        <>
          <Arrow x={226} y={29} length={40} />
          <Arrow x={226} y={75} length={40} />
          <Arrow x={435} y={75} length={34} />
          <Arrow x={610} y={96} length={55} down />
        </>
      )}
      <g transform={compact ? "translate(181 121)" : "translate(267 8)"}>
        <rect className={s.error} width={compact ? 158 : 168} height="42" />
        <text x="13" y="25" className={s.fail}>LOW_CONFIDENCE</text>
      </g>
      <g transform={compact ? "translate(181 248)" : "translate(267 54)"}>
        <rect className={s.paper} width={compact ? 158 : 168} height={compact ? 57 : 42} />
        <text x="13" y={compact ? 32 : 25}>headerless reading</text>
      </g>
      <g transform={compact ? "translate(181 335)" : "translate(470 54)"}>
        <rect className={s.paper} width={compact ? 158 : 196} height="42" />
        <text x="13" y="25">balance chain</text>
      </g>
      {steps.map(([step, first, second], i) => {
        const x = compact ? 2 : 2 + i * 138;
        const y = compact ? 2 + i * 94 : 152;
        const w = compact ? 164 : 112;
        return (
          <g key={step} transform={`translate(${x} ${y})`}>
            <Reveal delay={i * 200}>
              <rect width={w} height={compact ? 64 : 88} className={i === 4 ? s.success : s.paper} />
              <text className={s.title} x="10" y={compact ? 20 : 27}>{step}</text>
              <text className={s.muted} x="10" y={compact ? 38 : 51}>{first}</text>
              <text className={s.muted} x="10" y={compact ? 54 : 68}>{second}</text>
            </Reveal>
            {i < 4 && (compact ? <Arrow x={82} y={64} length={29} down /> : <Arrow x={112} y={44} length={25} />)}
          </g>
        );
      })}
      <Reveal delay={1100}>
        <Arrow x={gateX} y={gateY + (compact ? 36 : 44)} length={22} down />
        <text x={compact ? 8 : 525} y={gateY + 86}>
          <tspan className={s.pass}>released</tspan> or <tspan className={s.fail}>refused</tspan>
        </text>
      </Reveal>
    </>
  );
}

export function ArchitectureSection() {
  return (
    <Section id="architecture" title="The model can raise doubt. Only arithmetic releases." intro={sceneClaims.architecture}
      link={{ href: "/docs/model", label: "Model and limits" }}>
      <Drawing height={300} compactHeight={508}
        label="Files pass through guard, detection, parsing, normalisation and proof. Optional RoleNet predictions can trigger LOW_CONFIDENCE or suggest a headerless reading. A unique balance chain still needs independent checks before release.">
        {Architecture}
      </Drawing>
    </Section>
  );
}
