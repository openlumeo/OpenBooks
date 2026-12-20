import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { engineCommand, findEngine, type DiscoverOptions, type Engine } from "./discover.js";
import { EngineError } from "./errors.js";
import type { OpenBooksDocument, OpenBooksRefusal } from "./generated/openbooks.js";
import { nativeBinary } from "./native.js";
import { checkAborted, run, validateTimeout } from "./spawn.js";
import { validateDocument, validateRefusal } from "./validate.js";

export interface DocumentOptions {
  currency?: string;
  opening?: string;
  account?: string;
  allowDerivedOpening?: boolean;
  dateOrder?: "dmy" | "mdy";
  ocr?: boolean;
  model?: boolean;
}

export interface RunOptions extends DiscoverOptions, DocumentOptions {
  runTimeoutMs?: number;
  signal?: AbortSignal;
  maxOutputBytes?: number;
  maxDocumentBytes?: number;
  maxInputBytes?: number;
  accept?: readonly string[];
  native?: string | readonly string[] | false;
}

export interface RunJob {
  file: string;
  options?: DocumentOptions;
}

export interface Released {
  kind: "released";
  file: string;
  document: OpenBooksDocument;
}

export interface Refused {
  kind: "refused";
  file: string;
  code: string;
  message: string;
  document: OpenBooksRefusal;
  internal: boolean;
  restricted: boolean;
}

export type RunResult = Released | Refused;

export const isReleased = (r: RunResult): r is Released => r.kind === "released";

interface MachineLine { file: string; status: "ok" | "refused"; code: string | null; output: string; internal?: boolean }
export interface Input { path: string; sha: string }
const DEFAULT_RUN_TIMEOUT_MS = 120_000;
const DEFAULT_DOCUMENT_BYTES = 64 * 1024 * 1024;
const DEFAULT_INPUT_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_LOCAL_INPUT_BYTES = 2 * DEFAULT_INPUT_BYTES;
const MAX_ERROR_TAIL_LINES = 6;
const MAX_ERROR_TAIL_CHARS = 2000;
const NATIVE_NOT_PORTED_EXIT = 5;
const DOCUMENT_OPTIONS = ["currency", "opening", "account", "allowDerivedOpening", "dateOrder", "ocr", "model"] as const;

function isMachineLine(value: unknown): value is MachineLine {
  if (typeof value !== "object" || value === null) return false;
  const line = value as Partial<MachineLine>;
  return typeof line.file === "string" && typeof line.output === "string"
    && (line.internal === undefined || typeof line.internal === "boolean")
    && ((line.status === "ok" && line.code === null) || (line.status === "refused" && typeof line.code === "string"));
}

function flags(o: RunOptions): string[] {
  const a: string[] = [];
  if (o.currency) a.push("--currency", o.currency);
  if (o.opening !== undefined) {
    if (typeof o.opening !== "string" || !/^-?\d+(\.\d+)?$/.test(o.opening)) {
      throw new EngineError("input", 'opening must be a plain decimal string like "1000.00"');
    }
    a.push("--opening", o.opening);
  }
  if (o.account) a.push("--account", o.account);
  if (o.allowDerivedOpening) a.push("--allow-derived-opening");
  if (o.dateOrder) a.push("--date-order", o.dateOrder);
  if (o.ocr === false) a.push("--no-ocr");
  if (o.model !== false) a.push("--model");
  return a;
}

async function sha256(path: string, signal?: AbortSignal): Promise<string> {
  const h = createHash("sha256");
  for await (const chunk of createReadStream(path, { signal, highWaterMark: 1024 * 1024 })) h.update(chunk as Buffer);
  return h.digest("hex");
}

function lastLines(s: string): string {
  return s.trim().split(/\r?\n/).slice(-MAX_ERROR_TAIL_LINES).join("\n").slice(0, MAX_ERROR_TAIL_CHARS);
}

async function hashInput(path: string, maxInput: number, signal?: AbortSignal): Promise<string> {
  try {
    const metadata = await stat(path);
    if (!metadata.isFile()) throw new Error("not a file");
    if (metadata.size > maxInput) throw new Error(`input exceeds ${maxInput} bytes`);
    return await sha256(path, signal);
  } catch (cause) {
    checkAborted(signal);
    throw new EngineError("input", `cannot read ${basename(path)}: ${(cause as Error).message}`, undefined, { cause });
  }
}

async function readInputs(files: readonly string[], maxInput: number, signal?: AbortSignal): Promise<Input[]> {
  const inputs: Input[] = [];
  for (const file of files) {
    const path = resolve(file);
    inputs.push({ path, sha: await hashInput(path, maxInput, signal) });
  }
  return inputs;
}

export function splitBatches(inputs: readonly Input[]): Input[][] {
  const batches: Input[][] = [[]];
  let hashes = new Set<string>();
  for (const input of inputs) {
    if (hashes.has(input.sha)) {
      batches.push([]);
      hashes = new Set();
    }
    batches[batches.length - 1]!.push(input);
    hashes.add(input.sha);
  }
  return batches;
}

export function parseMachineLines(stdout: string): MachineLine[] {
  const records = stdout.trim().split(/\r?\n/).filter(Boolean);
  const lines: MachineLine[] = [];
  for (const [index, raw] of records.entries()) {
    let value: unknown;
    try { value = JSON.parse(raw); } catch { throw new EngineError("bad_output", "the engine printed something that is not JSON lines"); }
    if (index === records.length - 1 && typeof value === "object" && value !== null && "engine" in value) continue;
    if (!isMachineLine(value)) throw new EngineError("bad_output", `invalid engine result on line ${index + 1}`);
    lines.push(value);
  }
  return lines;
}

export async function runFiles(files: readonly string[], opts: RunOptions = {}): Promise<RunResult[]> {
  if (files.length === 0) return [];
  checkAborted(opts.signal);
  const pythonFlags = flags(opts);
  const nativeFlags = flags({ ...opts, model: false, ocr: true });
  const timeoutMs = opts.runTimeoutMs ?? DEFAULT_RUN_TIMEOUT_MS;
  validateTimeout(timeoutMs, "runTimeoutMs");
  const maxDocument = opts.maxDocumentBytes ?? DEFAULT_DOCUMENT_BYTES;
  if (!Number.isSafeInteger(maxDocument) || maxDocument < 1) {
    throw new EngineError("input", "maxDocumentBytes must be a positive whole number of bytes");
  }
  const maxInput = opts.maxInputBytes ?? DEFAULT_INPUT_BYTES;
  if (!Number.isSafeInteger(maxInput) || maxInput < 1 || maxInput > MAX_LOCAL_INPUT_BYTES) {
    throw new EngineError("input", `maxInputBytes must be between 1 and ${MAX_LOCAL_INPUT_BYTES}`);
  }
  const inputs = await readInputs(files, maxInput, opts.signal);
  checkAborted(opts.signal);
  const deadline = performance.now() + timeoutMs;
  const native = nativeCommand(opts);
  const results: RunResult[] = new Array<RunResult>(inputs.length);
  let pending = inputs.map((_, index) => index);
  if (native !== undefined) {
    pending = [];
    for (const [index, input] of inputs.entries()) {
      checkAborted(opts.signal);
      const result = await runNative(native, input, nativeFlags, opts, remainingMs(deadline, timeoutMs));
      if (result === undefined) pending.push(index);
      else results[index] = result;
    }
  }
  if (pending.length > 0) {
    const rest = await runPython(pending.map((index) => inputs[index]!), opts, {
      flags: pythonFlags, timeoutMs, maxDocument, maxInput, deadline, nativeTried: native !== undefined,
    });
    pending.forEach((index, k) => { results[index] = rest[k]!; });
  }
  return results;
}

function nativeCommand(opts: RunOptions): string[] | undefined {
  if (opts.native === false) return undefined;
  if (opts.native !== undefined) return typeof opts.native === "string" ? [opts.native] : [...opts.native];
  if (opts.python || process.env.OPENBOOKS_PYTHON) return undefined;
  const binary = nativeBinary();
  return binary === undefined ? undefined : [binary];
}

function remainingMs(deadline: number, timeoutMs: number): number {
  const remaining = Math.ceil(deadline - performance.now());
  if (remaining < 1) throw new EngineError("timeout", `the engine did not finish within ${timeoutMs} ms`);
  return remaining;
}

function errorCode(doc: unknown): string {
  const code = (doc as { error?: { code?: unknown } } | null)?.error?.code;
  return typeof code === "string" ? code : "";
}

async function runNative(
  command: readonly string[], input: Input, args: readonly string[], opts: RunOptions, timeoutMs: number,
): Promise<RunResult | undefined> {
  let r;
  try {
    r = await run([...command, input.path, ...args], { timeoutMs, signal: opts.signal, maxBytes: opts.maxOutputBytes, isolated: true });
  } catch (cause) {
    if (cause instanceof EngineError) throw cause;
    throw new EngineError("engine_fault", `could not start the native engine: ${(cause as Error).message}`, undefined, { cause });
  }
  if (r.code === NATIVE_NOT_PORTED_EXIT) return undefined;
  if (r.code !== 0 && r.code !== 1) {
    throw new EngineError("engine_fault", `the native engine failed (exit ${r.code ?? r.signal}): ${lastLines(r.stderr) || "no message"}`,
      "run: openbooks doctor");
  }
  const name = basename(input.path);
  let doc: unknown;
  try { doc = JSON.parse(r.stdout); } catch (cause) {
    throw new EngineError("bad_output", `the native engine printed something that is not JSON for ${name}`, undefined, { cause });
  }
  const line: MachineLine = r.code === 0
    ? { file: name, status: "ok", code: null, output: "" }
    : { file: name, status: "refused", code: errorCode(doc), output: "" };
  return verifyLine(line, doc, input.sha, name, opts);
}

async function inTempDir<T>(work: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(resolve(tmpdir(), "openbooks-"));
  try { return await work(dir); } finally { await rm(dir, { recursive: true, force: true }); }
}

const MISSING_MODEL = /^(Cannot load the model checkpoint|--model needs (PyTorch|the model assets))/;

export function isMissingModelRefusal(message: string): boolean {
  return MISSING_MODEL.test(message);
}

/**
 * The model cross-check is on by default, but a base engine (installed without the `scan` extra) has no PyTorch.
 * When the caller did not ask for the model and the engine refused only because it is missing, run those files again
 * without it: the release still has to prove its own arithmetic, so dropping an optional cross-check is safe.
 */
async function withoutMissingModel(
  batch: RunResult[], inputs: Input[], runFlags: string[], opts: RunOptions, deadline: number, timeoutMs: number,
  rerun: (inputs: Input[], flags: string[], timeoutMs: number) => Promise<RunResult[]>,
): Promise<RunResult[]> {
  if (opts.model !== undefined) return batch;
  const retry = batch.flatMap((r, i) => (r.kind === "refused" && r.code === "UNSUPPORTED_INPUT" && isMissingModelRefusal(r.message) ? [i] : []));
  if (retry.length === 0) return batch;
  const remaining = remainingMs(deadline, timeoutMs);
  const again = await rerun(retry.map((i) => inputs[i]!), runFlags.filter((f) => f !== "--model"), remaining);
  const merged = [...batch];
  retry.forEach((index, k) => { merged[index] = again[k]!; });
  return merged;
}

export async function* runJobs(jobs: Iterable<RunJob> | AsyncIterable<RunJob>, opts: RunOptions = {}): AsyncGenerator<RunResult> {
  for await (const job of jobs) {
    checkAborted(opts.signal);
    const overrides = Object.fromEntries(DOCUMENT_OPTIONS.flatMap((key) => {
      const value = job.options?.[key];
      return value === undefined ? [] : [[key, value]];
    }));
    yield await runFile(job.file, { ...opts, ...overrides });
  }
}

async function discoverForRun(opts: RunOptions): Promise<Engine> {
  const { signal } = opts;
  if (!signal) return findEngine(opts);
  let onAbort: () => void = () => {};
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(new EngineError("aborted", "the run was aborted"));
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    return await Promise.race([findEngine(opts), aborted]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

interface PythonPlan {
  flags: string[];
  timeoutMs: number;
  maxDocument: number;
  maxInput: number;
  deadline: number;
  nativeTried: boolean;
}

async function runPython(inputs: Input[], opts: RunOptions, plan: PythonPlan): Promise<RunResult[]> {
  let engine: Engine;
  try {
    engine = await discoverForRun(opts);
  } catch (cause) {
    if (plan.nativeTried && cause instanceof EngineError && (cause.kind === "python_not_found" || cause.kind === "engine_not_installed")) {
      const names = inputs.map((input) => basename(input.path)).join(", ");
      throw new EngineError("not_ported",
        `the native engine reads bank CSV only, and ${names} needs the Python engine, which is not set up here: ${cause.message}`,
        cause.hint);
    }
    throw cause;
  }
  const runFlags = [...plan.flags];
  if (plan.maxInput > DEFAULT_INPUT_BYTES && engine.info.max_local_file_bytes === MAX_LOCAL_INPUT_BYTES) {
    runFlags.push("--large-local");
  }
  const results: RunResult[] = [];
  for (const batch of engine.info.atomic_batches ? inputs.map(input => [input]) : splitBatches(inputs)) {
    checkAborted(opts.signal);
    const dir = await mkdtemp(resolve(tmpdir(), "openbooks-"));
    try {
      const remaining = remainingMs(plan.deadline, plan.timeoutMs);
      const batchResults = await runBatch(engine, dir, batch, runFlags, opts, remaining, plan.maxDocument);
      results.push(...await withoutMissingModel(batchResults, batch, runFlags, opts, plan.deadline, plan.timeoutMs,
        (retryInputs, retryFlags, left) => inTempDir((retryDir) => runBatch(engine, retryDir, retryInputs, retryFlags, opts, left, plan.maxDocument))));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  return results;
}

async function runBatch(
  engine: Engine, dir: string, inputs: Input[], flags: string[], opts: RunOptions, timeoutMs: number, maxDocument: number,
): Promise<RunResult[]> {
  const argv = [...engineCommand(engine), "run", "--machine", "--out", dir, ...flags, ...inputs.map((input) => input.path)];
  let r;
  try {
    r = await run(argv, { timeoutMs, signal: opts.signal, maxBytes: opts.maxOutputBytes, isolated: true });
  } catch (cause) {
    if (cause instanceof EngineError) throw cause;
    throw new EngineError("engine_fault", `could not start the engine: ${(cause as Error).message}`, undefined, { cause });
  }
  if (r.code !== 0 && r.code !== 1) {
    throw new EngineError("engine_fault", `the engine failed (exit ${r.code ?? r.signal}): ${lastLines(r.stderr) || "no message"}`,
      "run: openbooks doctor");
  }
  const lines = parseMachineLines(r.stdout);
  if (lines.length !== inputs.length) {
    throw new EngineError("bad_output", `expected ${inputs.length} results from the engine, got ${lines.length}`);
  }
  if ((r.code === 1) !== lines.some((line) => line.status === "refused")) {
    throw new EngineError("bad_output", "the engine exit code did not match the reported results");
  }

  const results: RunResult[] = [];
  for (const [index, line] of lines.entries()) {
    checkAborted(opts.signal);
    const { path, sha } = inputs[index]!;
    const name = basename(path);
    const target = join(dir, `${sha}.json`);
    if (line.file !== name || resolve(line.output) !== target) {
      throw new EngineError("bad_output", `the engine's output for ${name} does not belong to that input file`);
    }
    let doc: unknown;
    try { doc = await readDocument(target, maxDocument, opts.signal); } catch (cause) {
      checkAborted(opts.signal);
      if (cause instanceof EngineError) throw cause;
      throw new EngineError("bad_output", `could not read the engine's output for ${name}`, undefined, { cause });
    }
    results.push(verifyLine(line, doc, sha, name, opts));
  }
  return results;
}

function verifyLine(line: MachineLine, doc: unknown, sha: string, name: string, opts: RunOptions): RunResult {
  if (line.status === "ok") {
    checkDocument(doc, validateDocument);
    if (doc.file.sha256 !== sha || doc.file.name !== name) {
      throw new EngineError("bad_output", `the released document for ${name} does not match that input file`);
    }
    if (!doc.assertions.every((assertion) => assertion.passed) || !doc.assertions.some((assertion) => assertion.independent)) {
      throw new EngineError("bad_output", `the released document for ${name} has incomplete assertions`);
    }
  } else {
    checkDocument(doc, validateRefusal);
    if (doc.error.file_sha256 !== sha || doc.error.code !== line.code || Boolean(doc.error.internal) !== Boolean(line.internal)) {
      throw new EngineError("bad_output", `the refusal for ${name} does not match the input file or reported result`);
    }
  }
  return toResult(line, doc, sha, opts.accept);
}

async function readDocument(path: string, limit: number, signal?: AbortSignal): Promise<unknown> {
  const metadata = await lstat(path);
  const invalid = () => new EngineError("bad_output", `expected a regular proof document no larger than ${limit} bytes`);
  if (!metadata.isFile() || metadata.size > limit) throw invalid();

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of createReadStream(path, { signal })) {
    size += chunk.length;
    if (size > limit) throw invalid();
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks, size).toString("utf8"));
}

function checkDocument<T>(doc: unknown, validate: (value: unknown) => asserts value is T): asserts doc is T {
  try {
    validate(doc);
  } catch (cause) {
    throw new EngineError("bad_output", `${(cause as Error).message}. The installed engine and this package may be different versions.`,
      "install matching versions of @lumeo_hq/openbooks and the Python package openbooks", { cause });
  }
}

function toResult(line: MachineLine, doc: OpenBooksDocument | OpenBooksRefusal, sha: string, accept?: readonly string[]): RunResult {
  if (doc.status === "ok") {
    const layout = doc.file.layout_version;
    if (accept && !accept.includes(layout)) {
      const message = `this file is ${layout}, which is not one of the layouts this command reads (${accept.join(", ")})`;
      return {
        kind: "refused", file: line.file, code: "UNKNOWN_LAYOUT", message, internal: false, restricted: true,
        document: { schema_version: "openbooks.v1", status: "refused", data: null, error: { code: "UNKNOWN_LAYOUT", message, file_sha256: sha } },
      };
    }
    return { kind: "released", file: line.file, document: doc };
  }
  return { kind: "refused", file: line.file, code: doc.error.code, message: doc.error.message, document: doc,
           internal: line.internal === true, restricted: false };
}

export async function runFile(file: string, opts: RunOptions = {}): Promise<RunResult> {
  const [r] = await runFiles([file], opts);
  return r!;
}
