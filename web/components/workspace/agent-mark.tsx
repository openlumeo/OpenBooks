import { STAGES } from "@/lib/stages";
import type { RunTurn } from "@/lib/types";

const activity = {
  detect: "Identifying the format",
  parse: "Reading entries",
  normalise: "Normalising dates and amounts",
  balance: "Checking balances",
  validate: "Validating the result",
};

export function runActivity(files: RunTurn["files"]) {
  const file = files.find((item) => item.state === "running");
  if (!file) return files.some((item) => item.state === "queued") ? "Preparing files" : "Finishing review";
  const next = STAGES.find(({ id }) => !file.stages.includes(id));
  if (next) return activity[next.id];
  return file.stages.includes("validate") ? "Finishing review" : activity.validate;
}

// Two interlocking rows of strokes echo the striped Lumeo mark.
export function AgentMark({ working }: { working: boolean }) {
  return (
    <svg className="agent-mark" data-working={working} width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      {[5, 8, 10, 11, 11, 10, 8, 5].map((height, i) => (
        <g key={i} style={{ animationDelay: `${-i * 95}ms` }}>
          <rect x={2 + i * 2.6} y={i < 4 ? 12 - height : 10 - height * 0.46} width="1.8" height={i < 4 ? height : height * 0.46} />
          <rect x={2 + i * 2.6} y={i < 4 ? 14 : 12} width="1.8" height={i < 4 ? height * 0.46 : height} />
        </g>
      ))}
    </svg>
  );
}
