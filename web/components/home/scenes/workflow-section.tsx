import { Section } from "@/components/site";
import { sceneClaims } from "./claims";
import { Arrow, Drawing, Reveal, Tick } from "./drawing";
import s from "./drawing.module.css";

const stages = ["Detect", "Parse", "Normalise", "Balance", "Validate"];
const manual = [
  ["Download PDF", 41], ["Copy rows", 146], ["Fix dates", 233],
  ["Re-key amounts", 337], ["Sum in a sheet", 456], ["Compare closing", 580], ["?", 664],
] as const;

function Workflow(compact: boolean) {
  return (
    <>
      <g transform={compact ? "translate(108 4)" : "translate(2 50)"}>
        <path d="M0 0H114L126 12V36H0ZM114 0V12H126" className={s.paper} />
        <text x="12" y="22">statement.pdf</text>
      </g>
      {compact ? <Arrow x={171} y={40} length={22} down /> : <Arrow x={128} y={68} length={34} />}
      <g transform={compact ? "translate(50 63)" : "translate(163 4)"}>
        <rect width="242" height="128" className={s.paper} />
        <text x="17" y="25" className={s.title}>Open Books</text>
        <path d="M17 46H225" className={s.rule} />
        <path className={s.highlight} d="M17 46H225" stroke="var(--accent)" />
        {stages.map((stage, i) => (
          <g key={stage} transform={`translate(${17 + (i % 3) * 70} ${74 + Math.floor(i / 3) * 28})`}>
            <text x="11" y="4">{stage}</text>
            <Reveal delay={160 * i}><Tick x={0} y={0} /></Reveal>
          </g>
        ))}
      </g>
      <path className={s.wire} d={compact ? "M171 191V212H52V286M52 235H71M52 286H71" : "M405 68H435M435 33V103M435 33H467M435 103H467"} />
      <g transform={compact ? "translate(71 215)" : "translate(467 13)"}>
        <Reveal delay={850}>
          <rect className={s.success} width="202" height="40" />
          <text x="101" y="24" textAnchor="middle" className={s.pass}>openbooks.v1 · released</text>
        </Reveal>
        <g transform={compact ? "translate(0 51)" : "translate(0 70)"}>
          <Reveal delay={1050}>
            <rect className={s.error} width="202" height="40" />
            <text x="101" y="24" textAnchor="middle" className={s.fail}>refused · BALANCE_MISMATCH</text>
          </Reveal>
        </g>
      </g>
      <g transform={compact ? "translate(0 330)" : "translate(0 160)"} className={s.muted}>
        <path d={compact ? "M0 0H344" : "M0 0H672"} className={s.rule} />
        <text x="2" y="25" className={s.title}>By hand</text>
        {manual.map(([task, desktopX], i) => {
          const x = compact ? 171 : desktopX;
          const y = compact ? 30 + i * 31 : 55;
          return (
            <g key={task}>
              {i > 0 && (compact
                ? <Arrow x={x} y={y - 22} length={10} down />
                : <Arrow x={x - task.length * 3.3 - 19} y={y - 4} length={12} />)}
              <text x={x} y={y} textAnchor="middle">{task}</text>
            </g>
          );
        })}
      </g>
    </>
  );
}

export function WorkflowSection() {
  return (
    <Section id="workflow" title="One verified file instead of a copy-paste routine" intro={sceneClaims.workflow}
      link={{ href: "/docs/build-an-importer", label: "Build an importer" }}>
      <Drawing height={226} compactHeight={564}
        label="Open Books detects, parses, normalises, balances and validates a statement, then returns openbooks.v1 or a typed refusal. By hand, someone downloads the file, copies rows, fixes dates, retypes amounts, sums them and compares the closing balance.">
        {Workflow}
      </Drawing>
    </Section>
  );
}
