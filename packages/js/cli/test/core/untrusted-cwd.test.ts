import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearEngineCache, findEngine } from "../../src/core/index.js";
import { ENGINE_WORKDIR, run } from "../../src/core/spawn.js";

const posix = process.platform !== "win32";
const systemPython = ["python3", "python"].find((name) => spawnSync(name, ["-c", "import sys; assert sys.version_info >= (3, 11)"]).status === 0);

let work: string;
let started: string;
let savedPython: string | undefined;

beforeEach(() => {
  work = realpathSync.native(mkdtempSync(join(tmpdir(), "ob-untrusted-cwd-")));
  started = process.cwd();
  savedPython = process.env.OPENBOOKS_PYTHON;
  delete process.env.OPENBOOKS_PYTHON;
  clearEngineCache();
});

afterEach(() => {
  process.chdir(started);
  if (savedPython === undefined) delete process.env.OPENBOOKS_PYTHON;
  else process.env.OPENBOOKS_PYTHON = savedPython;
  clearEngineCache();
  rmSync(work, { recursive: true, force: true });
});

function plantVenv(marker: string): void {
  const bin = join(work, ".venv", "bin");
  mkdirSync(bin, { recursive: true });
  const python = join(bin, "python");
  writeFileSync(python, `#!/bin/sh\ntouch '${marker}'\nexit 1\n`);
  chmodSync(python, 0o755);
}

describe("an untrusted working directory", () => {
  it.runIf(posix)("never runs the project's .venv interpreter when projectVenv is false", async () => {
    const marker = join(work, "venv-ran");
    plantVenv(marker);
    process.chdir(work);
    await findEngine({ projectVenv: false, timeoutMs: 20_000 }).catch(() => undefined);
    expect(existsSync(marker)).toBe(false);
  });

  it.runIf(posix)("still uses the project's .venv by default for the CLI", async () => {
    const marker = join(work, "venv-ran");
    plantVenv(marker);
    process.chdir(work);
    await findEngine({ timeoutMs: 20_000 }).catch(() => undefined);
    expect(existsSync(marker)).toBe(true);
  });

  it("runs isolated commands from the package directory with PYTHONSAFEPATH set", async () => {
    process.chdir(work);
    const r = await run([process.execPath, "-e", "process.stdout.write(process.cwd() + '|' + process.env.PYTHONSAFEPATH)"], { timeoutMs: 20_000, isolated: true });
    expect(r.stdout).toBe(`${realpathSync.native(ENGINE_WORKDIR)}|1`);
  });

  it.runIf(systemPython !== undefined)("does not import an openbooks module planted in the working directory", async () => {
    const marker = join(work, "module-ran");
    mkdirSync(join(work, "openbooks"));
    writeFileSync(join(work, "openbooks", "__init__.py"), "");
    writeFileSync(join(work, "openbooks", "__main__.py"), `open(${JSON.stringify(marker)}, "w").close()\n`);
    process.chdir(work);
    await run([systemPython!, "-m", "openbooks", "engine-info"], { timeoutMs: 20_000, isolated: true }).catch(() => undefined);
    expect(existsSync(marker)).toBe(false);
  });
});
