import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { clearEngineCache, EngineError, NATIVE_BINARY_ENV, nativeBinary, PLATFORM_PACKAGES, runFile } from "../../src/core/index.js";
import { isMissingModelRefusal } from "../../src/core/engine.js";
import { runDoctor } from "../../src/doctor/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const cliDir = resolve(here, "../..");
const workspaceDir = resolve(here, "../../..");
const fakePython = [process.execPath, join(here, "fake-engine.mjs")];
const fakeNative = [process.execPath, join(here, "fake-native.mjs")];
const BANK_HEADER = "Date,Narration,Withdrawal Amt,Deposit Amt,Closing Balance\n";

const scratch: string[] = [];

function makeDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "openbooks-native-"));
  scratch.push(dir);
  return dir;
}

function installPackage(root: string, name: string, exe: string | undefined): string {
  const pkgDir = join(root, "node_modules", ...name.split("/"));
  mkdirSync(pkgDir, { recursive: true });
  writeFileSync(join(pkgDir, "package.json"), JSON.stringify({ name, version: "0.3.2" }));
  if (exe === undefined) return pkgDir;
  mkdirSync(join(pkgDir, "bin"), { recursive: true });
  writeFileSync(join(pkgDir, "bin", exe), "");
  return join(pkgDir, "bin", exe);
}

function csvFile(name: string): string {
  const path = join(makeDir(), name);
  writeFileSync(path, BANK_HEADER);
  return path;
}

afterEach(() => {
  vi.unstubAllEnvs();
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
  delete process.env[NATIVE_BINARY_ENV];
  delete process.env.FAKE_NATIVE_MODE;
  delete process.env.FAKE_MODE;
  clearEngineCache();
});

describe("native engine resolver", () => {
  it("finds the binary inside the installed platform package", () => {
    const root = makeDir();
    const expected = installPackage(root, "@lumeo_hq/openbooks-linux-x64", "openbooks-verify");
    const found = nativeBinary({ platform: "linux", arch: "x64", env: {}, anchor: join(root, "app", "index.js") });
    expect(found).toBeDefined();
    expect(realpathSync(found!)).toBe(realpathSync(expected));
  });

  it("looks for the .exe on Windows", () => {
    const root = makeDir();
    const expected = installPackage(root, "@lumeo_hq/openbooks-win32-x64", "openbooks-verify.exe");
    const found = nativeBinary({ platform: "win32", arch: "x64", env: {}, anchor: join(root, "app", "index.js") });
    expect(found).toBeDefined();
    expect(realpathSync(found!)).toBe(realpathSync(expected));
  });

  it("returns nothing when the platform package is not installed", () => {
    const root = makeDir();
    expect(nativeBinary({ platform: "darwin", arch: "arm64", env: {}, anchor: join(root, "app", "index.js") })).toBeUndefined();
  });

  it("returns nothing when the package is installed but its binary is missing", () => {
    const root = makeDir();
    installPackage(root, "@lumeo_hq/openbooks-linux-arm64", undefined);
    expect(nativeBinary({ platform: "linux", arch: "arm64", env: {}, anchor: join(root, "app", "index.js") })).toBeUndefined();
  });

  it("returns nothing for a platform that has no native engine", () => {
    const root = makeDir();
    installPackage(root, "@lumeo_hq/openbooks-linux-x64", "openbooks-verify");
    expect(nativeBinary({ platform: "freebsd", arch: "x64", env: {}, anchor: join(root, "app", "index.js") })).toBeUndefined();
    expect(nativeBinary({ platform: "linux", arch: "ia32", env: {}, anchor: join(root, "app", "index.js") })).toBeUndefined();
  });

  it("uses OPENBOOKS_NATIVE when it names an existing file", () => {
    const override = join(makeDir(), "openbooks-verify");
    writeFileSync(override, "");
    expect(nativeBinary({ platform: "linux", arch: "x64", env: { [NATIVE_BINARY_ENV]: override } })).toBe(override);
  });

  it("fails loudly when OPENBOOKS_NATIVE names a missing file instead of falling back silently", () => {
    const missing = join(makeDir(), "nope");
    let caught: unknown;
    try {
      nativeBinary({ platform: "linux", arch: "x64", env: { [NATIVE_BINARY_ENV]: missing } });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(EngineError);
    expect((caught as EngineError).kind).toBe("engine_not_installed");
    expect((caught as EngineError).message).toContain(NATIVE_BINARY_ENV);
  });

  it("ignores a blank OPENBOOKS_NATIVE", () => {
    const root = makeDir();
    expect(nativeBinary({ platform: "linux", arch: "x64", env: { [NATIVE_BINARY_ENV]: "   " }, anchor: join(root, "app", "index.js") })).toBeUndefined();
  });
});

describe("platform packages stay in step with the wrapper", () => {
  const wrapper = JSON.parse(readFileSync(join(cliDir, "package.json"), "utf8")) as {
    version: string; license: string; optionalDependencies: Record<string, string>;
  };

  it("pins every platform package to the wrapper's version and lists exactly the resolver's packages", () => {
    expect(Object.keys(wrapper.optionalDependencies).sort()).toEqual(Object.values(PLATFORM_PACKAGES).sort());
    for (const spec of Object.values(wrapper.optionalDependencies)) expect(spec).toBe(`workspace:${wrapper.version}`);
  });

  it.each(Object.entries(PLATFORM_PACKAGES))("the %s manifest names %s and matches its target", (key, name) => {
    const [os, cpu] = key.split("-");
    const manifest = JSON.parse(readFileSync(join(workspaceDir, `openbooks-${key}`, "package.json"), "utf8")) as {
      name: string; version: string; license: string; os: string[]; cpu: string[]; files: string[];
    };
    expect(manifest.name).toBe(name);
    expect(manifest.version).toBe(wrapper.version);
    expect(manifest.license).toBe("Apache-2.0");
    expect(manifest.os).toEqual([os]);
    expect(manifest.cpu).toEqual([cpu]);
    expect(manifest.files).toEqual(["bin"]);
    expect(existsSync(join(workspaceDir, `openbooks-${key}`, "bin", ".gitkeep"))).toBe(true);
  });

  it("the wrapper declares Apache-2.0", () => {
    expect(wrapper.license).toBe("Apache-2.0");
  });
});

describe("missing-model retry matcher", () => {
  it.each([
    "Cannot load the model checkpoint (ModuleNotFoundError). Check roles_head.pt and the PyTorch installation.",
    "--model needs PyTorch (torch is missing)",
    "--model needs the model assets",
  ])("recognises %j", (message) => {
    expect(isMissingModelRefusal(message)).toBe(true);
  });

  it.each([
    "PARSE_ERROR: bad row",
    "the checkpoint is fine; Cannot load the model checkpoint appears later",
    "--model is not needed for this file",
  ])("does not recognise %j", (message) => {
    expect(isMissingModelRefusal(message)).toBe(false);
  });
});

describe("native routing", () => {
  it("falls back to the Python engine for a layout the native engine does not port", async () => {
    process.env.FAKE_NATIVE_MODE = "not_ported";
    process.env.FAKE_MODE = "ok";
    const r = await runFile(csvFile("fallback.csv"), { native: fakeNative, python: fakePython });
    expect(r).toMatchObject({ kind: "refused", code: "UNKNOWN_LAYOUT" });
  });

  it("says which layout needs Python when no Python engine can run it", async () => {
    process.env.FAKE_NATIVE_MODE = "not_ported";
    const e = await runFile(csvFile("no-python.csv"), { native: fakeNative, python: "definitely-not-a-python-xyz" }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(EngineError);
    expect(e).toMatchObject({ kind: "not_ported" });
    expect((e as EngineError).message).toContain("no-python.csv");
    expect((e as EngineError).hint).toContain("openbooks setup");
  });

  it("treats a native usage error as an engine fault, not a fallback", async () => {
    process.env.FAKE_NATIVE_MODE = "usage";
    const e = await runFile(csvFile("usage.csv"), { native: fakeNative, python: fakePython }).catch((x: unknown) => x);
    expect(e).toMatchObject({ kind: "engine_fault" });
  });

  it("refuses a native refusal that lacks the proof contract (no file hash)", async () => {
    process.env.FAKE_NATIVE_MODE = "refusal_without_evidence";
    const e = await runFile(csvFile("no-evidence.csv"), { native: fakeNative, python: fakePython }).catch((x: unknown) => x);
    expect(e).toMatchObject({ kind: "bad_output" });
  });

  it("rejects native output that is not JSON", async () => {
    process.env.FAKE_NATIVE_MODE = "garbage";
    const e = await runFile(csvFile("garbage.csv"), { native: fakeNative, python: fakePython }).catch((x: unknown) => x);
    expect(e).toMatchObject({ kind: "bad_output" });
  });

  it("skips the native engine entirely when native is false, even if OPENBOOKS_NATIVE is broken", async () => {
    process.env[NATIVE_BINARY_ENV] = join(makeDir(), "missing");
    process.env.FAKE_MODE = "ok";
    const r = await runFile(csvFile("disabled.csv"), { native: false, python: fakePython });
    expect(r).toMatchObject({ kind: "refused", code: "UNKNOWN_LAYOUT" });
  });

  it("reports a broken OPENBOOKS_NATIVE as a typed error", async () => {
    process.env[NATIVE_BINARY_ENV] = join(makeDir(), "missing");
    vi.stubEnv("OPENBOOKS_PYTHON", undefined);
    const e = await runFile(csvFile("broken-override.csv")).catch((x: unknown) => x);
    expect(e).toMatchObject({ kind: "engine_not_installed" });
  });
});

function setEnv(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

describe("doctor without Python", () => {
  it("passes the native engine and warns about Python when no Python can be found", async () => {
    const saved = { PATH: process.env.PATH, OPENBOOKS_HOME: process.env.OPENBOOKS_HOME, OPENBOOKS_PYTHON: process.env.OPENBOOKS_PYTHON };
    clearEngineCache();
    setEnv("PATH", "");
    setEnv("OPENBOOKS_HOME", makeDir());
    setEnv("OPENBOOKS_PYTHON", undefined);
    process.env[NATIVE_BINARY_ENV] = csvFile("native-stub");
    try {
      const rep = await runDoctor({});
      expect(rep.checks.find((c) => c.id === "engine.native")).toMatchObject({ status: "pass" });
      expect(rep.checks.find((c) => c.id === "engine.python_not_found")).toMatchObject({ status: "warn" });
      expect(rep.ok).toBe(true);
    } finally {
      setEnv("PATH", saved.PATH);
      setEnv("OPENBOOKS_HOME", saved.OPENBOOKS_HOME);
      setEnv("OPENBOOKS_PYTHON", saved.OPENBOOKS_PYTHON);
    }
  });
});
