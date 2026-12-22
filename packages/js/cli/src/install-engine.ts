import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import {
  clearEngineCache,
  EngineError,
  engineRequirement,
  engineSeries,
  findEngine,
  isEngineInSeries,
  managedEnvDir,
  managedPython,
  runProcess,
} from "./core/index.js";

export interface InstallOptions {
  /** Also install OCR and the typed model heads (EasyOCR, PyTorch): a large download. */
  scan?: boolean;
  /** Install into this interpreter instead of the managed environment in ~/.openbooks. */
  python?: string;
  /** Run pip even when a matching engine is already installed. */
  force?: boolean;
  timeoutMs?: number;
  log?: (line: string) => void;
}

export type InstallResult =
  | { status: "present"; detail: string; python: string }
  | { status: "installed"; detail: string; python: string }
  | { status: "failed"; detail: string; hint?: string };

/** The pip version range of the engine this package runs on, such as `~=0.2.0`. */
export function engineRange(): string {
  return `~=${engineSeries()}.0`;
}

function systemPythons(): string[][] {
  return process.platform === "win32" ? [["py", "-3"], ["python"]] : [["python3"], ["python"]];
}

function isMissingBinary(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";
}

async function pickPython(candidates: string[][]): Promise<{ python: string[] } | { problem: string }> {
  let sawOld = false;
  let probeFailure: string | undefined;
  for (const python of candidates) {
    try {
      const r = await runProcess([...python, "-c", "import sys; print(int(sys.version_info >= (3, 11)))"], { timeoutMs: 15_000, isolated: true });
      if (r.code !== 0) continue;
      if (r.stdout.trim() === "1") return { python };
      sawOld = true;
    } catch (error: unknown) {
      if (!isMissingBinary(error) && probeFailure === undefined) {
        probeFailure = error instanceof Error ? error.message : String(error);
      }
    }
  }
  if (sawOld) return { problem: "Python was found but it is older than 3.11" };
  if (probeFailure !== undefined) return { problem: `Python probe failed: ${probeFailure}` };
  return { problem: "no Python interpreter was found" };
}

const NEED_PYTHON = "install Python 3.11 or newer from https://www.python.org/downloads/, then run: openbooks setup";

/** Create the managed virtual environment in ~/.openbooks/engine (or OPENBOOKS_HOME) unless it already exists. */
async function ensureManagedEnv(log: (line: string) => void): Promise<{ python: string[] } | { problem: string; hint?: string }> {
  const python = managedPython();
  if (existsSync(python)) return { python: [python] };
  const picked = await pickPython(systemPythons());
  if ("problem" in picked) return { problem: picked.problem, hint: NEED_PYTHON };
  const dir = managedEnvDir();
  log(`creating the Open Books Python environment in ${dir}`);
  await mkdir(dirname(dir), { recursive: true });
  let r;
  try {
    r = await runProcess([...picked.python, "-m", "venv", dir], { timeoutMs: 5 * 60_000, isolated: true });
  } catch (e) {
    return { problem: `could not create the environment: ${(e as Error).message}` };
  }
  if (r.code !== 0 || !existsSync(python)) {
    const debian = /ensurepip|python3-venv/.test(r.stderr);
    const tail = r.stderr.trim().split(/\r?\n/).slice(-3).join(" ").trim();
    return {
      problem: `could not create the environment in ${dir}`,
      ...(debian
        ? { hint: "install the venv module (for example: sudo apt install python3-venv), then run: openbooks setup" }
        : tail ? { hint: tail } : {}),
    };
  }
  return { python: [python] };
}

export async function installEngine(opts: InstallOptions = {}): Promise<InstallResult> {
  const log = opts.log ?? (() => {});
  const spec = engineRequirement(opts.scan ?? false);
  const explicit = opts.python ?? process.env.OPENBOOKS_PYTHON;

  if (!opts.force && !opts.scan) {
    try {
      const e = await findEngine(explicit ? { python: explicit } : {});
      if (isEngineInSeries(e.info.version)) {
        return { status: "present", detail: `the Open Books engine ${e.info.version} is already installed`, python: e.python.join(" ") };
      }
    } catch (e) {
      if (!(e instanceof EngineError)) return { status: "failed", detail: (e as Error).message };
    }
  }

  let target: { python: string[] } | { problem: string; hint?: string };
  if (explicit) {
    const picked = await pickPython([[explicit]]);
    target = "problem" in picked ? { problem: picked.problem, hint: NEED_PYTHON } : picked;
  } else {
    target = await ensureManagedEnv(log);
  }
  if ("problem" in target) return { status: "failed", detail: target.problem, ...(target.hint ? { hint: target.hint } : {}) };

  log(`installing the Python engine: pip install ${spec}${opts.scan ? " (OCR and PyTorch: this can take several minutes)" : ""}`);
  let r;
  try {
    r = await runProcess([...target.python, "-m", "pip", "install", "--disable-pip-version-check", "--upgrade", spec], { timeoutMs: opts.timeoutMs ?? 20 * 60_000, isolated: true });
  } catch (e) {
    return { status: "failed", detail: `pip did not finish: ${(e as Error).message}`, hint: `run it yourself: ${target.python.join(" ")} -m pip install "${spec}"` };
  }
  if (r.code !== 0) {
    const tail = r.stderr.trim().split(/\r?\n/).slice(-6).join("\n");
    if (/externally-managed-environment/.test(r.stderr)) {
      return {
        status: "failed",
        detail: "this Python is managed by your operating system and refuses installs",
        hint: "run openbooks setup without --python (and without OPENBOOKS_PYTHON) so it uses its own environment in ~/.openbooks",
      };
    }
    return { status: "failed", detail: `pip exited with code ${r.code}\n${tail}`, hint: `run it yourself: ${target.python.join(" ")} -m pip install "${spec}"` };
  }

  clearEngineCache();
  try {
    const e = await findEngine({ python: target.python });
    if (!isEngineInSeries(e.info.version)) {
      return { status: "failed", detail: `pip succeeded but Python still loads Open Books ${e.info.version}`, hint: "run: openbooks setup --force" };
    }
    return { status: "installed", detail: `installed the Open Books engine ${e.info.version}`, python: target.python.join(" ") };
  } catch (e) {
    return { status: "failed", detail: `pip succeeded but the engine does not load: ${(e as Error).message}`, hint: "run: openbooks doctor" };
  }
}
