"use client";

import { useEffect, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/site/button";
import { Section } from "@/components/site/section";
import type { EngineDoc, RunParams, Stage } from "@/lib/types";
import { intro } from "./claims";
import { categories, fileProblem, runDemo, samples, stages, type DemoSample } from "./demo-data";
import { DemoOutput, StatementPreview } from "./demo-output";
import styles from "./demo.module.css";

type Run =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "running"; steps: Stage[] }
  | { status: "complete"; steps: Stage[]; doc: EngineDoc };

const orders = [["", "From file"], ["dmy", "Day first"], ["mdy", "Month first"]] as const;

export function DemoPanel() {
  const [selected, setSelected] = useState<DemoSample | File>(samples[0]);
  const [category, setCategory] = useState<DemoSample["category"]>(samples[0].category);
  const [currency, setCurrency] = useState("INR");
  const [order, setOrder] = useState<RunParams["date_order"]>("dmy");
  const [run, setRun] = useState<Run>({ status: "idle" });
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  function reset() {
    active.current?.abort();
    setRun({ status: "idle" });
  }

  function choose(choice: DemoSample | File) {
    reset();
    setSelected(choice);
    if ("id" in choice) {
      setCategory(choice.category);
      setOrder("dmy"); // The sample catalog declares day first for all six files.
      setCurrency("INR");
    } else {
      setOrder(undefined);
    }
  }

  function chooseFiles(files: FileList | null) {
    if (!files?.length) return;
    const message = fileProblem(files);
    if (message) {
      reset();
      setRun({ status: "error", message: message + " Your previous selection is still active." });
    } else if (files[0]) {
      choose(files[0]);
    }
  }

  async function verify() {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    let steps: Stage[] = [];
    setRun({ status: "running", steps });
    try {
      const doc = await runDemo(selected, { currency, date_order: order }, signal, stage => {
        steps = [...steps, stage];
        setRun({ status: "running", steps });
      });
      if (!signal.aborted) setRun({ status: "complete", doc, steps });
    } catch (error) {
      if (!signal.aborted) setRun({
        status: "error",
        message: error instanceof Error ? error.message : "The engine is unavailable. Try again shortly.",
      });
    }
  }

  const sample = "id" in selected ? selected : null;
  const name = "id" in selected ? selected.label : selected.name;
  const running = run.status === "running";
  return (
    <Section id="playground" width="wide" spacing="none" as="div">
      <div className={styles.mat} role="region" aria-label="Statement playground">
        <div className={styles.panel}>
          <div className={styles.controls}>
            <div role="group" aria-label="Sample category" className={styles.segment}>
              {categories.map(label => (
                <button type="button" key={label} aria-pressed={label === category}
                  onClick={() => choose(samples.find(item => item.category === label)!)}>
                  {label}
                </button>
              ))}
            </div>
            <div role="group" aria-label="Date order" className={styles.segment} id="date-order">
              <span>Date order</span>
              {orders.map(([value, label]) => (
                <button type="button" key={label} aria-pressed={value === (order ?? "")}
                  onClick={() => { reset(); setOrder(value || undefined); }}>{label}</button>
              ))}
            </div>
          </div>
          <div className={styles.samples} role="group" aria-label="Synthetic samples">
            <span>Try one</span>
            {samples.filter(item => item.category === category).map(item => (
              <button type="button" key={item.id} aria-pressed={sample === item}
                onClick={() => choose(item)}>{item.label}</button>
            ))}
          </div>
          <div className={styles.work}>
            <div className={styles.input}>
              <input type="file" hidden ref={picker} accept=".pdf,.csv,.xlsx"
                onChange={event => { chooseFiles(event.target.files); event.target.value = ""; }} />
              <button className={styles.drop} type="button" data-drag={dragging}
                onClick={() => picker.current?.click()}
                onDragOver={event => { event.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={event => { event.preventDefault(); setDragging(false); chooseFiles(event.dataTransfer.files); }}>
                <Upload aria-hidden size={18} />
                <strong>Drop a PDF, CSV or XLSX, or click to browse</strong>
                <span>{intro.storage}</span>
              </button>
              <form className={styles.command} onSubmit={event => { event.preventDefault(); void verify(); }}>
                <label>Currency
                  <input value={currency} required pattern="[A-Z]{3}" title="Three-letter currency code"
                    autoComplete="off" maxLength={3} className="site-mono"
                    onChange={event => { reset(); setCurrency(event.target.value.toUpperCase()); }} />
                </label>
                <Button type="submit" arrow disabled={running}>{running ? "Running…" : "Run"}</Button>
              </form>
              {run.status === "complete" && (sample?.id === "ok_bank_csv" || sample?.id === "bad_bank_balance_break") && (
                <>
                  <StatementPreview sample={sample} />
                  {sample.id === "bad_bank_balance_break" && run.doc.status === "refused" && run.doc.error.code === "BALANCE_MISMATCH" && (
                    <p>In this synthetic sample, row 7 prints <code>436.47</code>. The previous balance minus the debit gives <code>741.54 − 305.08 = 436.46</code>.</p>
                  )}
                </>
              )}
            </div>
            <div className={styles.result}>
              <div className={styles.filename}>{sample ? "Synthetic sample · " : "Selected file · "}{name}</div>
              <ol className={styles.steps} aria-label="Engine stages">
                {stages.map(stage => (
                  <li key={stage} data-active={"steps" in run && run.steps.includes(stage)}>{stage}</li>
                ))}
              </ol>
              {run.status === "error" && <p role="alert">{run.message}</p>}
              {running && <p role="status">Checking {name}…</p>}
              {run.status === "idle" && <StatementPreview sample={sample} />}
              {run.status === "complete" && <DemoOutput doc={run.doc} />}
            </div>
          </div>
        </div>
      </div>
    </Section>
  );
}
