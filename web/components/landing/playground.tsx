"use client";

import { useEffect, useRef, useState } from "react";
import { fetchSampleFile, getSamples, runFiles } from "@/lib/engine-client";
import { FileSearch, Play } from "lucide-react";
import { TabList, tabIds } from "./tab-list";
import { TABS, type PlaygroundTab, type RunState } from "./playground-data";
import { PlaygroundOutput } from "./playground-output";
import { ProductSuite } from "./product-suite";
import art from "./playground-stage.module.css";
import styles from "./playground.module.css";

const tools = TABS.filter(item => item.id !== "model");
const documents = [
  ["ok_bank_csv", "Bank statement", "CSV"],
  ["ok_pdf_text", "Bank statement", "PDF"],
  ["ok_razorpay", "Razorpay settlement", "CSV"],
  ["ok_tds", "Form 26AS", "CSV"],
  ["ok_tb_xlsx", "Trial balance", "XLSX"],
  ["bad_bank_balance_break", "Balance mismatch", "CSV"],
] as const;

export function Playground() {
  const [tab, setTab] = useState<PlaygroundTab>("extract");
  const [state, setState] = useState<RunState>({ kind: "idle" });
  const [selected, setSelected] = useState<(typeof documents)[number][0]>("ok_bank_csv");
  const active = useRef<AbortController | null>(null);
  const catalog = useRef<Awaited<ReturnType<typeof getSamples>> | null>(null);

  async function runSample([id, name]: typeof documents[number]) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    setState({ kind: "running", name, stages: [] });
    try {
      catalog.current ??= await getSamples();
      const sample = catalog.current.find(item => item.id === id);
      if (signal.aborted) return;
      if (!sample) throw new Error("Sample unavailable");
      const file = await fetchSampleFile(sample, signal);
      for await (const event of runFiles([file], sample.params, {}, signal)) {
        if (signal.aborted) return;
        if (event.type === "stage") {
          setState(previous => previous.kind === "running"
            ? { ...previous, stages: [...previous.stages, event.stage] } : previous);
        } else if (event.type === "done") {
          setState({ kind: "doc", name, doc: event.doc });
          return;
        }
      }
      throw new Error("Incomplete run");
    } catch (error) {
      if (signal.aborted) return;
      catalog.current = null;
      setState({ kind: "error", message: error instanceof Error && error.message ? error.message : "Engine unavailable. Try again shortly." });
    }
  }

  useEffect(() => () => active.current?.abort(), []);

  return (
    <section id="playground" aria-label="Statement playground" className={styles.band}>
      <div className={styles.stage} id="products">
        <div className={art.backdrop} aria-hidden="true">
          <div className={art.glow} />
          <div className={art.halftone} />
          <div className={art.vignette} />
        </div>
        <div className={styles.bar}>
          <TabList items={tools} value={tab} onChange={setTab} label="Try Open Books on a sample" idBase="pg" />
        </div>
        <div className={styles.body}>
          <div className={styles.input}>
            <div className={styles.sampleHeading}>
              <FileSearch className={styles.dropIcon} aria-hidden="true" />
              <div><strong>Choose a sample</strong><span>See how the engine reads a document.</span></div>
            </div>
            <div className={styles.sampleGrid} role="group" aria-label="Sample documents">
              {documents.map(item => (
                <button key={item[0]} type="button" className={styles.document}
                  aria-pressed={selected === item[0]} onClick={() => { active.current?.abort(); setSelected(item[0]); setState({ kind: "idle" }); }}>
                  {item[1]} <small>{item[2]}</small>
                </button>
              ))}
            </div>
            <button type="button" className={`btn btn-primary-landing ${styles.testButton}`}
              disabled={state.kind === "running"}
              onClick={() => { const item = documents.find(document => document[0] === selected); if (item) void runSample(item); }}>
              <Play size={16} aria-hidden="true" />{state.kind === "running" ? "Processing…" : state.kind === "error" ? "Retry sample" : "Test a file"}
            </button>
          </div>
          <div role="tabpanel" id={tabIds("pg", tab).panel} aria-labelledby={tabIds("pg", tab).tab}
            tabIndex={0} className={`${styles.output} ${styles.pane}`} aria-busy={state.kind === "running"}>
            <PlaygroundOutput tab={tab} state={state} />
          </div>
        </div>
        <ProductSuite id={tab as Exclude<PlaygroundTab, "model">} onSelect={setTab} />
      </div>
    </section>
  );
}
