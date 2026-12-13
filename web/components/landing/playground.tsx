"use client";

import { useEffect, useRef, useState } from "react";
import { fetchSampleFile, getSamples, runFiles } from "@/lib/engine-client";
import { ArrowRight, Upload } from "lucide-react";
import { TabList, tabIds } from "./tab-list";
import { isAccepted, TABS, type PlaygroundTab, type RunState } from "./playground-data";
import { PlaygroundOutput } from "./playground-output";
import art from "./playground-stage.module.css";
import styles from "./playground.module.css";

type Tool = Exclude<PlaygroundTab, "model">;
const tools = TABS.filter((item): item is { id: Tool; label: string } => item.id !== "model");
const documents = [
  ["ok_bank_csv", "Bank statement", "CSV"],
  ["ok_pdf_text", "Bank statement", "PDF"],
  ["ok_razorpay", "Razorpay settlement", "CSV"],
  ["ok_tds", "Form 26AS", "CSV"],
  ["ok_tb_xlsx", "Trial balance", "XLSX"],
  ["bad_bank_balance_break", "Balance mismatch", "CSV"],
] as const;

const allowed = [".pdf", ".csv", ".xlsx"];
const instructions = {
  extract: "Trace extracted values to their source",
  classify: "Identify the document type and layout",
  split: "Group rows by the size you choose",
  parse: "Parse dates and values into rows",
};

type SampleChoice = typeof documents[number];

export function Playground() {
  const [tab, setTab] = useState<Tool>("extract");
  const [state, setState] = useState<RunState>({ kind: "idle" });
  const [selected, setSelected] = useState<SampleChoice | File>(documents[0]);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const sample = selected instanceof File ? null : selected;
  const active = useRef<AbortController | null>(null);
  const catalog = useRef<Awaited<ReturnType<typeof getSamples>> | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    const stage = stageRef.current;
    if (!video || !stage || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry) return;
      if (entry.isIntersecting && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) void video.play().catch(() => {});
      else video.pause();
    }, { threshold: 0.05 });
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  function choose(choice: SampleChoice | File) {
    active.current?.abort();
    setSelected(choice);
    setState({ kind: "idle" });
  }

  function chooseFile(files: FileList | null) {
    if (!files?.length) return;
    const file = files[0];
    if (files.length !== 1 || !file || !isAccepted(file.name, allowed) || !file.size || file.size > 20 * 1024 * 1024) {
      active.current?.abort();
      setState({ kind: "error", message: "Choose one non-empty PDF, CSV or XLSX file up to 20 MB. Your previous selection is still active." });
      return;
    }
    choose(file);
  }

  async function run() {
    const name = selected instanceof File ? selected.name : selected[1];
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    setState({ kind: "running", name, stages: [] });
    try {
      let file: File;
      let params = {};
      if (selected instanceof File) {
        file = selected;
      } else {
        catalog.current ??= await getSamples();
        if (signal.aborted) return;
        const entry = catalog.current.find(item => item.id === selected[0]);
        if (!entry) throw new Error("Sample unavailable. Choose another sample or upload a file.");
        file = await fetchSampleFile(entry, signal);
        params = entry.params;
      }
      for await (const event of runFiles([file], params, {}, signal)) {
        if (signal.aborted) return;
        if (event.type === "error") throw new Error(event.message);
        if (event.type === "stage") {
          setState(previous => previous.kind === "running"
            ? { ...previous, stages: [...previous.stages, event.stage] } : previous);
        } else if (event.type === "done") {
          setState({ kind: "doc", name, doc: event.doc });
          return;
        }
      }
      throw new Error("No result was returned. Please try again.");
    } catch (error) {
      if (signal.aborted) return;
      catalog.current = null;
      setState({ kind: "error", message: error instanceof Error && error.message ? error.message : "Engine unavailable. Try again shortly." });
    }
  }

  useEffect(() => () => active.current?.abort(), []);

  return (
    <section id="playground" aria-label="Statement playground" className={styles.band}>
      <div className={styles.stage} id="products" ref={stageRef}>
        <div className={art.backdrop} aria-hidden="true">
          <video ref={videoRef} className={art.video} muted playsInline loop preload="metadata" aria-hidden="true">
            <source src="/motion/hero-loop.webm" type="video/webm" />
            <source src="/motion/hero-loop.mp4" type="video/mp4" />
          </video>
          <div className={art.vignette} />
        </div>
        <div className={styles.console}>
          <div className={styles.bar}>
            <TabList items={tools} value={tab} onChange={setTab} label="Document tools" idBase="pg" />
          </div>
          <div className={styles.body}>
            <div className={styles.command}>
              <span>{instructions[tab]}</span>
              <button type="button" disabled={state.kind === "running"} onClick={run}>
                {state.kind === "running" ? "Running…" : state.kind === "error" ? "Retry" : "Run"} <ArrowRight size={18} aria-hidden="true" />
              </button>
            </div>
            <input hidden type="file" ref={picker} accept={allowed.join(",")} onChange={event => {
              chooseFile(event.target.files);
              event.target.value = "";
            }} />
            <button type="button" className={styles.drop} data-drag={dragging}
              onClick={() => picker.current?.click()}
              onDragOver={event => { event.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={event => { event.preventDefault(); setDragging(false); chooseFile(event.dataTransfer.files); }}>
              <Upload size={24} aria-hidden="true" />
              <strong>{selected instanceof File ? selected.name : "Drop a document here or click to browse"}</strong>
              <span>{selected instanceof File ? "Your file is ready · Run to process it" : "Upload one PDF, CSV or XLSX · Up to 20 MB"}</span>
            </button>
            <div className={styles.samples} role="group" aria-label="Sample documents">
              <span>Select a sample, then Run</span>
              {documents.map(item => (
                <button type="button" key={item[0]} aria-pressed={sample === item} onClick={() => choose(item)}>
                  {item[1]} <span>{item[2]}</span>
                </button>
              ))}
            </div>
            <div role="tabpanel" id={tabIds("pg", tab).panel} aria-labelledby={tabIds("pg", tab).tab}
              tabIndex={0} className={state.kind === "idle" ? styles.idle : styles.pane} aria-busy={state.kind === "running"}>
              {state.kind === "idle" ? <span role="status">Ready to run · {selected instanceof File ? selected.name : selected[1] + " " + selected[2]}</span>
                : <PlaygroundOutput tab={tab} state={state} />}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
