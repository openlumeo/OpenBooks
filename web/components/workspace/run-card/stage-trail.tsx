import { useId } from "react";
import { Check, X } from "lucide-react";
import { STAGES, stageForRefusal } from "@/lib/stages";
import type { FileRun } from "@/lib/types";

type State = "done" | "active" | "stopped" | "pending";

export function stopStageIndex(completed: readonly string[]): number {
  const firstOpen = STAGES.findIndex((s) => !completed.includes(s.id));
  return firstOpen === -1 ? STAGES.length - 1 : firstOpen;
}

export function stageStates(f: FileRun): State[] {
  const doc = f.doc;
  if (doc?.status === "ok") return STAGES.map(() => "done");
  if (doc?.status === "refused") {
    const stopAt = stageForRefusal(doc.error.code);
    const stop = STAGES.findIndex((s) => s.id === stopAt);
    return STAGES.map((_, i) => (i < stop ? "done" : i === stop ? "stopped" : "pending"));
  }
  if (f.state === "running") {
    const firstOpen = STAGES.findIndex((s) => !f.stages.includes(s.id));
    return STAGES.map((s, i) => (f.stages.includes(s.id) ? "done" : i === firstOpen ? "active" : "pending"));
  }
  if (f.state === "interrupted") {
    const stop = stopStageIndex(f.stages);
    return STAGES.map((s, i) => (i === stop ? "stopped" : f.stages.includes(s.id) ? "done" : "pending"));
  }
  if (f.state === "done") return STAGES.map((s) => (f.stages.includes(s.id) ? "done" : "pending"));
  return STAGES.map(() => "pending");
}

export function interruptionDetails(file: FileRun, error?: string, diagnostic?: string) {
  const completed = STAGES.filter((s) => file.stages.includes(s.id));
  const stopped = STAGES[stopStageIndex(file.stages)]!;
  const allCompleted = completed.length === STAGES.length;
  const stageText = allCompleted
    ? `Stopped at ${stopped.label}, before a result was returned.`
    : completed.length > 0
      ? `Stopped at ${stopped.label} (${completed.map((s) => s.label).join(", ")} completed).`
      : `Stopped before ${stopped.label} completed.`;
  const label = diagnostic?.trim() || `interrupted:${stopped.id}`;
  const message = error?.trim() || undefined;
  return { stageText, label, message };
}

export function StageTrail({
  file,
  error,
  diagnostic,
}: {
  file: FileRun;
  error?: string;
  diagnostic?: string;
}) {
  const states = stageStates(file);
  const interrupted = !file.doc && file.state === "interrupted" ? interruptionDetails(file, error, diagnostic) : null;
  const finishedWithoutResult = !file.doc && file.state === "done";
  const hintId = useId();
  return (
    <>
      <ol className="stages" aria-label="Pipeline stages">
        {STAGES.map((s, i) => {
          const st = states[i]!;
          const word =
            st === "done"
              ? "passed"
              : st === "stopped"
                ? "stopped here"
                : st === "active"
                  ? "in progress"
                  : "not reached";
          return (
            <li
              key={s.id}
              className={`stage stage--${st}`}
              title={s.hint}
              aria-describedby={`${hintId}-${s.id}`}
            >
              <span className="stage-mark" aria-hidden="true">
                {st === "done" ? (
                  <Check size={13} strokeWidth={2} />
                ) : st === "stopped" ? (
                  <X size={13} strokeWidth={2} />
                ) : st === "active" ? (
                  <span className="dot dot--live" />
                ) : (
                  <span className="dot" />
                )}
              </span>
              <span className="stage-label">{s.label}</span>
              <span className="sr-only">{` ${word}`}</span>
              <span id={`${hintId}-${s.id}`} className="sr-only">
                {s.hint}
              </span>
            </li>
          );
        })}
      </ol>
      {interrupted && (
        <div
          className="interrupted-recovery"
          role="status"
          style={{
            padding: "10px 18px",
            borderBottom: "1px solid var(--hairline-soft)",
            gap: "6px 12px",
          }}
        >
          <span className="t-body-sm" style={{ minWidth: 0 }}>
            {interrupted.stageText}
            {interrupted.message ? ` ${interrupted.message}` : ""}
          </span>
          <span className="tag tag--bad mono-label" title="Interruption diagnostic">
            {interrupted.label}
          </span>
        </div>
      )}
      {finishedWithoutResult && (
        <div role="status" style={{ padding: "10px 18px", borderBottom: "1px solid var(--hairline-soft)" }}>
          <span className="t-body-sm">This file finished without a result.</span>
        </div>
      )}
    </>
  );
}
