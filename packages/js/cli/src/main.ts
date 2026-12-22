import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Command, CommanderError } from "commander";
import { EngineError, findEngine, MAX_TIMEOUT_MS, runFiles, SETUP_SCAN_COMMAND, type RunOptions, type RunResult } from "./core/index.js";
import * as gateways from "./gateways/index.js";
import * as statements from "./statements/index.js";
import * as tax from "./tax/index.js";
import { runDoctor } from "./doctor/index.js";
import { installEngine } from "./install-engine.js";
import { SELF_TEST_STATEMENT } from "./mcp/constants.js";
import { formatDoctorText, formatRunJson, formatRunText } from "./output.js";

export const EXIT = { ok: 0, refused: 1, usage: 2, engine: 3 } as const;

export interface IO {
  out: (s: string) => void;
  err: (s: string) => void;
}

interface RunFlags {
  currency?: string;
  opening?: string;
  account?: string;
  allowDerivedOpening?: boolean;
  dateOrder?: "dmy" | "mdy";
  ocr?: boolean;
  model?: boolean;
  out?: string;
  json?: boolean;
  python?: string;
  timeout?: string;
  maxDocumentBytes?: string;
}

type Runner = (files: readonly string[], opts: RunOptions) => Promise<RunResult[]>;

function addRunOptions(c: Command): Command {
  return c
    .option("--currency <code>", "currency, if the file does not state one")
    .option("--opening <amount>", "opening balance as a plain decimal such as 1000.00, if the file does not state one")
    .option("--account <number>")
    .option("--allow-derived-opening", "derive the opening balance from the first row (not independent evidence)")
    .option("--date-order <order>", "day/month order of numeric dates: dmy or mdy")
    .option("--no-ocr", "refuse scans instead of running OCR")
    .option("--model", "cross-check PDFs and scans with the typed model heads")
    .option("--no-model", "skip the model cross-check for PDFs and scans")
    .option("--out <dir>", "also write each document, named <sha256>.json, into this directory")
    .option("--json", "print the results as JSON instead of one line per file")
    .option("--python <path>", "the Python interpreter that has Open Books installed (default: OPENBOOKS_PYTHON, ./.venv, the environment from openbooks setup, then the system Python)")
    .option("--timeout <ms>", "stop the engine after this many milliseconds (default 120000)")
    .option("--max-document-bytes <bytes>", "maximum bytes per proof document (default 67108864)");
}

function toOptions(f: RunFlags): RunOptions {
  if (f.dateOrder && f.dateOrder !== "dmy" && f.dateOrder !== "mdy") throw new CommanderError(2, "openbooks.badOption", "--date-order must be dmy or mdy");
  const o: RunOptions = {};
  if (f.currency) o.currency = f.currency;
  if (f.opening !== undefined) o.opening = f.opening;
  if (f.account) o.account = f.account;
  if (f.allowDerivedOpening) o.allowDerivedOpening = true;
  if (f.dateOrder) o.dateOrder = f.dateOrder;
  if (f.ocr === false) o.ocr = false;
  if (f.model !== undefined) o.model = f.model;
  if (f.python) o.python = f.python;
  if (f.timeout !== undefined) o.runTimeoutMs = parseTimeout(f.timeout);
  if (f.maxDocumentBytes !== undefined) o.maxDocumentBytes = parseMaxDocumentBytes(f.maxDocumentBytes);
  return o;
}

function usageError(message: string): CommanderError {
  return new CommanderError(EXIT.usage, "openbooks.badOption", message);
}

export function parseTimeout(raw: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > MAX_TIMEOUT_MS) {
    throw usageError(`--timeout must be a whole number from 1 to ${MAX_TIMEOUT_MS} milliseconds`);
  }
  return n;
}

export function parseMaxDocumentBytes(raw: string): number {
  const bytes = Number(raw);
  if (!/^[0-9]+$/.test(raw) || !Number.isSafeInteger(bytes) || bytes < 1) {
    throw usageError("--max-document-bytes must be a positive whole number");
  }
  return bytes;
}

async function writeAtomic(path: string, text: string): Promise<void> {
  const tmp = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(tmp, text, { encoding: "utf8", flag: "wx" });
    await rename(tmp, path);
  } finally {
    await rm(tmp, { force: true });
  }
}

const MCP_PACKAGE_ARGS = ["-y", "-p", "@lumeo_hq/openbooks", "openbooks-mcp"] as const;

function shellQuote(arg: string): string {
  return /^[A-Za-z0-9_./:@=+-]+$/.test(arg) ? arg : `"${arg.replace(/(["\\$`])/g, "\\$1")}"`;
}

export function mcpConfig(opts: { root?: string; python?: string } = {}): { command: string; args: string[] } {
  const args: string[] = [...MCP_PACKAGE_ARGS];
  if (opts.root) args.push("--root", resolve(opts.root));
  if (opts.python) args.push("--python", resolve(opts.python));
  return { command: "npx", args };
}

export function formatMcpConfig(opts: { root?: string; python?: string } = {}): string {
  const cfg = mcpConfig(opts);
  const line = [cfg.command, ...cfg.args].map(shellQuote).join(" ");
  const json = JSON.stringify({ mcpServers: { openbooks: cfg } }, null, 2);
  return [
    "Claude Code:",
    `  claude mcp add openbooks -- ${line}`,
    "Codex:",
    `  codex mcp add openbooks -- ${line}`,
    "Claude Desktop, Cursor, Cline, Gemini CLI (add to the client's MCP settings file):",
    json.split("\n").map((l) => `  ${l}`).join("\n"),
    "",
  ].join("\n");
}

async function runSample(python: string | undefined): Promise<RunResult> {
  const dir = await mkdtemp(join(tmpdir(), "openbooks-sample-"));
  try {
    const path = join(dir, "sample-statement.sta");
    await writeFile(path, SELF_TEST_STATEMENT, "utf8");
    const [result] = await statements.runFiles([path], { model: false, ...(python ? { python } : {}) });
    return result as RunResult;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function describeSample(r: RunResult): string {
  if (r.kind === "released") {
    const n = r.document.data.transactions.length;
    return `sample statement: released, ${n} transaction${n === 1 ? "" : "s"} proven between the printed opening and closing balances`;
  }
  return `sample statement: refused ${r.code}: ${r.message}`;
}

const NEXT_STEPS = [
  "Next:",
  "  openbooks statement.csv --currency INR --opening 1000.00   verify your own file",
  "  openbooks mcp-config --root <folder>                       connect an AI agent to a folder of statements",
  "",
].join("\n");

async function runAndReport(files: string[], flags: RunFlags, runner: Runner, io: IO): Promise<number> {
  const results = await runner(files, toOptions(flags));
  if (flags.out && (results.length === 1 || results.every(r => r.kind === "released"))) {
    await mkdir(flags.out, { recursive: true });
    for (const r of results) {
      const sha = r.kind === "released" ? r.document.file.sha256 : r.document.error.file_sha256;
      await writeAtomic(join(flags.out, `${sha}.json`), JSON.stringify(r.document, null, 2) + "\n");
    }
  }
  io.out(flags.json ? formatRunJson(results) : formatRunText(results));
  return results.every((r) => r.kind === "released") ? EXIT.ok : EXIT.refused;
}

export async function main(argv: string[], io: IO = { out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s) }): Promise<number> {
  let code: number = EXIT.ok;
  const program = new Command("openbooks")
    .description("Financial documents in, one proven JSON per file out (or a typed refusal). Usage: openbooks <files...> [options]")
    .version((JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version, "-V, --version", "print the version")
    .exitOverride()
    .configureOutput({ writeOut: io.out, writeErr: io.err });
  const set = (n: number) => { code = n; };

  addRunOptions(program.command("run", { isDefault: true }).description("read any supported file").argument("<files...>"))
    .action(async (files: string[], f: RunFlags) => set(await runAndReport(files, f, runFiles, io)));

  const family = (name: string, desc: string, run: Runner) => {
    const g = program.command(name).description(desc);
    addRunOptions(g.command("run", { isDefault: true }).description(`read ${name} files only; anything else is refused`).argument("<files...>"))
      .action(async (files: string[], f: RunFlags) => set(await runAndReport(files, f, run, io)));
  };
  family("statements", "bank statements: CSV, OFX, MT940, PDF and scans", statements.runFiles);
  family("gateways", "payment gateways: Stripe, Razorpay, PayPal, Wise", gateways.runFiles);
  family("tax", "tax and ledger documents: 26AS, AIS, FIRA, 1099-B, trial balance", tax.runFiles);

  program.command("doctor").description("check this machine: Node, Python, the engine, providers and model integrity")
    .option("--json", "machine-readable output").option("--strict", "treat warnings as failures").option("--deep", "also import PyTorch and load the model")
    .option("--python <path>", "the Python interpreter to check")
    .action(async (f: { json?: boolean; strict?: boolean; deep?: boolean; python?: string }) => {
      const rep = await runDoctor({ deep: f.deep, strict: f.strict, ...(f.python ? { python: f.python } : {}) });
      io.out(f.json ? JSON.stringify(rep, null, 2) + "\n" : formatDoctorText(rep));
      set(rep.ok ? EXIT.ok : EXIT.refused);
    });

  program.command("setup").alias("install-engine")
    .description("set up the Python engine in its own environment (~/.openbooks), then check it on a built-in sample")
    .option("--scan", "also install OCR and the typed model heads for scans and photos (EasyOCR, PyTorch: a large download)")
    .option("--force", "reinstall even if a working engine is already present")
    .option("--python <path>", "install into this Python interpreter instead of the Open Books environment")
    .action(async (f: { scan?: boolean; force?: boolean; python?: string }) => {
      const r = await installEngine({ ...(f.scan ? { scan: true } : {}), ...(f.force ? { force: true } : {}), ...(f.python ? { python: f.python } : {}), log: (l) => io.out(`${l}\n`) });
      if (r.status === "failed") {
        io.err(`openbooks: ${r.detail}\n${r.hint ? `  ${r.hint}\n` : ""}`);
        set(EXIT.engine);
        return;
      }
      io.out(`${r.detail} (${r.python})\n`);
      const sample = await runSample(f.python);
      io.out(`${describeSample(sample)}\n`);
      if (sample.kind !== "released") { set(EXIT.engine); return; }
      if (!f.scan) io.out(`Scans and photos need OCR. Add it any time with: ${SETUP_SCAN_COMMAND}\n`);
      io.out(`\nOpen Books is ready.\n${NEXT_STEPS}`);
    });

  program.command("try").description("run a built-in synthetic MT940 statement through the engine and show the result")
    .option("--json", "print the full released document").option("--python <path>", "the Python interpreter that has Open Books installed")
    .action(async (f: { json?: boolean; python?: string }) => {
      const r = await runSample(f.python);
      io.out(f.json ? JSON.stringify(r.document, null, 2) + "\n" : `${describeSample(r)}\n`);
      set(r.kind === "released" ? EXIT.ok : EXIT.refused);
    });

  program.command("mcp-config").description("print ready-to-paste settings that connect an AI agent (Claude, Codex, Cursor and others) to the MCP server")
    .option("--root <dir>", "let the agent read files in this folder")
    .option("--python <path>", "pin the Python interpreter the server uses")
    .option("--json", "print only the mcpServers JSON")
    .action((f: { root?: string; python?: string; json?: boolean }) => {
      const opts = { ...(f.root ? { root: f.root } : {}), ...(f.python ? { python: f.python } : {}) };
      io.out(f.json ? JSON.stringify({ mcpServers: { openbooks: mcpConfig(opts) } }, null, 2) + "\n" : formatMcpConfig(opts));
    });

  program.command("engine-info").description("print the engine version, contract version and installed layouts as JSON")
    .option("--python <path>", "the Python interpreter to ask")
    .action(async (f: { python?: string }) => {
      io.out(JSON.stringify((await findEngine(f.python ? { python: f.python } : {})).info, null, 2) + "\n");
    });

  try {
    await program.parseAsync(argv, { from: "user" });
    return code;
  } catch (e) {
    if (e instanceof CommanderError) {
      if (e.code === "openbooks.badOption") io.err(`openbooks: ${e.message}\n`);
      return e.exitCode === 0 ? EXIT.ok : EXIT.usage;
    }
    if (e instanceof EngineError) {
      io.err(`openbooks: ${e.message}\n${e.hint ? `  ${e.hint}\n` : ""}`);
      if (/\[scan\]/.test(e.message)) io.err(`  or, with the npm package: ${SETUP_SCAN_COMMAND}\n`);
      return EXIT.engine;
    }
    io.err(`openbooks: unexpected error: ${(e as Error).message}\n`);
    return EXIT.engine;
  }
}
