import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Where `openbooks setup` keeps its own Python environment for the engine: OPENBOOKS_HOME, or ~/.openbooks.
 * It lives in the user's home, not in a project, so a cloned repository cannot plant an interpreter there.
 */
export function openbooksHome(): string {
  const configured = process.env.OPENBOOKS_HOME;
  return configured && configured.trim() !== "" ? configured : join(homedir(), ".openbooks");
}

/** The virtual environment that `openbooks setup` creates and manages. */
export function managedEnvDir(home: string = openbooksHome()): string {
  return join(home, "engine");
}

/** The interpreter inside the managed environment, whether or not it exists yet. */
export function managedPython(home: string = openbooksHome()): string {
  const dir = managedEnvDir(home);
  return process.platform === "win32" ? join(dir, "Scripts", "python.exe") : join(dir, "bin", "python");
}

export function hasManagedPython(home: string = openbooksHome()): boolean {
  return existsSync(managedPython(home));
}

/** The engine release series this package speaks to, such as "0.2", from package.json's openbooks.engine field. */
export function engineSeries(): string {
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { openbooks?: { engine?: string } };
  const series = pkg.openbooks?.engine;
  if (!series || !/^[0-9]+\.[0-9]+$/.test(series)) throw new Error("package.json is missing openbooks.engine (a series such as \"0.2\")");
  return series;
}

/** The pip requirement for the engine, such as `openbooks~=0.2.0` or `openbooks[scan]~=0.2.0`. */
export function engineRequirement(scan = false): string {
  return `openbooks${scan ? "[scan]" : ""}~=${engineSeries()}.0`;
}

export function isEngineInSeries(version: string, series: string = engineSeries()): boolean {
  return version === series || version.startsWith(`${series}.`);
}

export const SETUP_COMMAND = "npx -y @lumeo_hq/openbooks setup";
export const SETUP_SCAN_COMMAND = "npx -y @lumeo_hq/openbooks setup --scan";
