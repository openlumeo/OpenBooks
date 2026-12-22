import { describe, expect, it } from "vitest";
import { interruptionDetails, stageStates, stopStageIndex } from "@/components/workspace/run-card/stage-trail";
import type { FileRun } from "@/lib/types";

const interrupted = (stages: string[]) =>
  ({ state: "interrupted", stages, doc: undefined }) as unknown as FileRun;

describe("stopStageIndex", () => {
  it("points at the first open stage", () => {
    expect(stopStageIndex(["detect", "parse"])).toBe(2);
  });

  it("points at the last stage when every stage is already present", () => {
    expect(stopStageIndex(["detect", "parse", "normalise", "balance"])).toBe(3);
  });
});

describe("stageStates for an interrupted run", () => {
  it("marks the last stage as the stop point when every stage id is present", () => {
    expect(stageStates(interrupted(["detect", "parse", "normalise", "balance"]))).toEqual([
      "done",
      "done",
      "done",
      "stopped",
    ]);
  });

  it("marks the first open stage as the stop point and the rest as not reached", () => {
    expect(stageStates(interrupted(["detect", "parse"]))).toEqual(["done", "done", "stopped", "pending"]);
  });

  it("marks the first stage as the stop point when nothing completed", () => {
    expect(stageStates(interrupted([]))).toEqual(["stopped", "pending", "pending", "pending"]);
  });
});

describe("interruptionDetails agrees with the stage marks", () => {
  it("names the last stage as the stop point when every stage id is present", () => {
    const details = interruptionDetails(interrupted(["detect", "parse", "normalise", "balance"]));
    expect(details.stageText).toBe("Stopped at Balance, before a result was returned.");
    expect(details.label).toBe("interrupted:balance");
  });

  it("names the first open stage when some stages are open", () => {
    const details = interruptionDetails(interrupted(["detect", "parse"]));
    expect(details.stageText).toBe("Stopped at Normalise (Detect, Parse completed).");
    expect(details.label).toBe("interrupted:normalise");
  });

  it("uses the stop stage when nothing completed", () => {
    const details = interruptionDetails(interrupted([]));
    expect(details.stageText).toBe("Stopped before Detect completed.");
  });
});
