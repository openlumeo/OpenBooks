import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as core from "../src/core/index.js";
import { clearEngineCache, findEngine } from "../src/core/index.js";
import * as gateways from "../src/gateways/index.js";
import * as statements from "../src/statements/index.js";
import * as tax from "../src/tax/index.js";
import { runDoctor } from "../src/doctor/index.js";
import { EXIT, main } from "../src/main.js";
import { engineRange, installEngine } from "../src/install-engine.js";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../../..");
const venv = join(repo, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
const python = process.env.OPENBOOKS_PYTHON ?? (existsSync(venv) ? venv : undefined);
const fake = join(repo, "packages/js/cli/test/core/fake-engine.mjs");

const sharedDir = join(repo, "packages/py/openbooks/tests/fixtures/shared");
const MT940 = readFileSync(join(sharedDir, "mt940_balanced.sta"), "utf8");
const MT940_TAMPERED = readFileSync(join(sharedDir, "mt940_tampered_closing.sta"), "utf8");
const BANK = "Date,Narration,Withdrawal Amt,Deposit Amt,Closing Balance\n01/01/2026,Pay,,5.00,1005.00\n";
const STRIPE = "balance_transaction_id,created,currency,gross,fee,net\nt1,2026-01-15 10:00:00,usd,100.00,3.20,96.80\n";
const work = mkdtempSync(join(tmpdir(), "ob-cli-test-"));
const file = (n: string, t: string) => { const p = join(work, n); writeFileSync(p, t); return p; };

function capture() {
  const o: string[] = [], e: string[] = [];
  return { io: { out: (s: string) => o.push(s), err: (s: string) => e.push(s) }, out: () => o.join(""), err: () => e.join("") };
}

afterEach(() => {
  if (process.env.FAKE_MODE) clearEngineCache();
  delete process.env.FAKE_MODE;
});

describe.skipIf(!python)("openbooks CLI with the real engine", () => {
  const base = ["--currency", "INR", "--date-order", "dmy", "--python", python ?? ""];

  it("exits 0 when everything is released", async () => {
    const c = capture();
    expect(await main(["run", file("a.sta", MT940), ...base], c.io)).toBe(EXIT.ok);
    expect(c.out()).toContain("a.sta: released mt940.v1");
  });

  it("refuses a caller-opened CSV as BALANCE_MISMATCH with exit 1", async () => {
    const c = capture();
    expect(await main(["run", file("caller.csv", BANK), ...base, "--opening", "1000"], c.io)).toBe(EXIT.refused);
    expect(c.out()).toContain("caller.csv: refused BALANCE_MISMATCH");
  });

  it("runs files without the run subcommand, also for a family", async () => {
    const c = capture();
    expect(await main([file("d.sta", MT940), ...base], c.io)).toBe(EXIT.ok);
    expect(c.out()).toContain("d.sta: released mt940.v1");
    const f = capture();
    expect(await main(["gateways", file("e.sta", MT940), ...base], f.io)).toBe(EXIT.refused);
    expect(f.out()).toContain("e.sta: refused UNKNOWN_LAYOUT");
  });

  it("still dispatches real subcommands ahead of the default", async () => {
    const c = capture();
    expect(await main(["engine-info", "--python", python ?? ""], c.io)).toBe(EXIT.ok);
    expect(c.out()).toContain("openbooks.v1");
  });

  it("exits 1 when something is refused, and still prints the rest", async () => {
    const c = capture();
    const code = await main(["run", file("b.sta", MT940), file("c.sta", MT940_TAMPERED), ...base], c.io);
    expect(code).toBe(EXIT.refused);
    expect(c.out()).toContain("b.sta: released");
    expect(c.out()).toContain("c.sta: refused BALANCE_MISMATCH");
  });

  it("refuses an ambiguous day/month file as AMBIGUOUS_DATE when no date order is declared", async () => {
    const c = capture();
    const code = await main(["run", file("amb.csv", BANK), "--currency", "INR", "--opening", "1000", "--python", python ?? ""], c.io);
    expect(code).toBe(EXIT.refused);
    expect(c.out()).toContain("amb.csv: refused AMBIGUOUS_DATE");
  });

  it("restricts a family command to its own layouts", async () => {
    const c = capture();
    const code = await main(["gateways", "run", file("d.sta", MT940), file("e.csv", STRIPE), ...base], c.io);
    expect(code).toBe(EXIT.refused);
    expect(c.out()).toContain("d.sta: refused UNKNOWN_LAYOUT");
    expect(c.out()).toContain("e.csv: released stripe_balance.v1");
  });

  it("prints machine-readable JSON with --json", async () => {
    const c = capture();
    await main(["run", file("f.sta", MT940), ...base, "--json"], c.io);
    const j = JSON.parse(c.out());
    expect(j[0]).toMatchObject({ file: "f.sta", status: "released" });
    expect(j[0].document.schema_version).toBe("openbooks.v1");
  });

  it("writes each document as <sha256>.json with --out", async () => {
    const dir = join(work, "out");
    await main(["run", file("g.sta", MT940), ...base, "--out", dir], capture().io);
    const names = readdirSync(dir);
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(/^[0-9a-f]{64}\.json$/);
    expect(JSON.parse(readFileSync(join(dir, names[0]!), "utf8")).status).toBe("ok");
  });

  it("exits 3 with a message when the input does not exist", async () => {
    const c = capture();
    expect(await main(["run", join(work, "missing.csv"), ...base], c.io)).toBe(EXIT.engine);
    expect(c.err()).toContain("missing.csv");
  });

  it("exits 2 for usage errors", async () => {
    expect(await main(["run"], capture().io)).toBe(EXIT.usage);
    expect(await main(["run", file("h.csv", BANK), ...base, "--date-order", "ymd"], capture().io)).toBe(EXIT.usage);
    expect(await main(["run", file("i.csv", BANK), "--timeout", "soon", ...base], capture().io)).toBe(EXIT.usage);
    expect(await main([], capture().io)).toBe(EXIT.usage);
  });

  it("--help exits 0", async () => {
    const c = capture();
    expect(await main(["--help"], c.io)).toBe(EXIT.ok);
    expect(c.out()).toContain("statements");
  });
});

describe("openbooks CLI when the engine is unusable", () => {
  it("prints an actionable error for invalid run flags", async () => {
    const c = capture();
    expect(await main(["run", "file.csv", "--timeout", "2147483648"], c.io)).toBe(EXIT.usage);
    expect(c.err()).toContain("--timeout must be");
  });

  it("exits 3 and says what to do when Python is missing", async () => {
    const c = capture();
    expect(await main(["run", file("j.csv", BANK), "--python", "no-such-python-xyz"], c.io)).toBe(EXIT.engine);
    expect(c.err()).toContain("openbooks setup");
  });
});

describe.skipIf(!python)("provider wrappers", () => {
  it("list exactly the layouts the engine knows for their family", async () => {
    const { info } = await findEngine({ python: python! });
    const owned = (dist: string) => info.known_layouts.filter((l) => l.distribution.replace("openbooks-", "openbooks.") === dist).map((l) => l.id);
    expect([...statements.LAYOUTS].filter((l) => l !== "bank_statement_pdf.v1").sort()).toEqual(owned("openbooks.statements").sort());
    expect([...statements.LAYOUTS]).toContain("bank_statement_pdf.v1");
    expect([...gateways.LAYOUTS].sort()).toEqual(owned("openbooks.gateways").sort());
    expect([...tax.LAYOUTS].sort()).toEqual(owned("openbooks.tax").sort());
  });

  it("never release a layout outside their list", async () => {
    const r = await tax.runFile(file("k.csv", STRIPE), { python: python!, currency: "USD" });
    expect(r.kind).toBe("refused");
  });
});

describe("doctor wrapper", () => {
  it.skipIf(!python)("returns the Python-side checks plus a Node check", async () => {
    const rep = await runDoctor({ python: python! });
    expect(rep.schema).toBe("openbooks.doctor.v1");
    expect(rep.checks.map((c) => c.id)).toEqual(expect.arrayContaining(["node.version", "core.import", "registry.load"]));
    expect(rep.ok).toBe(rep.summary.fail === 0);
  });

  it("reports a missing Python as a failed check, not an exception", async () => {
    const rep = await runDoctor({ python: "no-such-python-xyz" });
    expect(rep.ok).toBe(false);
    expect(rep.checks.find((c) => c.id === "engine.python_not_found")).toMatchObject({ status: "fail" });
  });

  it("reports a missing engine as a failed check with the install command", async () => {
    process.env.FAKE_MODE = "no_module";
    const rep = await runDoctor({ python: [process.execPath, fake] });
    expect(rep.checks.find((c) => c.id === "engine.engine_not_installed")?.fix).toContain("openbooks setup");
  });
});

describe("setup", () => {
  it("moves an outdated engine into its own environment in OPENBOOKS_HOME", async () => {
    const home = mkdtempSync(join(tmpdir(), "ob-home-"));
    const before = process.env.OPENBOOKS_HOME;
    const pinned = process.env.OPENBOOKS_PYTHON;
    process.env.OPENBOOKS_HOME = home;
    delete process.env.OPENBOOKS_PYTHON;
    const managed = core.managedPython(home);
    const info = {
      name: "openbooks", version: "0.1.0", schema_version: "openbooks.v1", layout_api: 1,
      python: "legacy-python", layouts: [], known_layouts: [], frontends: [], linker: false,
    };
    const discover = vi.spyOn(core, "findEngine")
      .mockResolvedValueOnce({ python: ["legacy-python"], info, module: "openbooks_core" })
      .mockResolvedValueOnce({ python: [managed], info: { ...info, version: "0.2.0" } });
    const run = vi.spyOn(core, "runProcess").mockImplementation(async (argv) => {
      if (argv.includes("venv")) {
        mkdirSync(dirname(managed), { recursive: true });
        writeFileSync(managed, "");
        return { code: 0, stdout: "", stderr: "" };
      }
      if (argv.includes("-c")) return { code: 0, stdout: "1\n", stderr: "" };
      return { code: 0, stdout: "", stderr: "" };
    });
    try {
      expect(await installEngine()).toMatchObject({ status: "installed", python: managed });
      expect(run).toHaveBeenCalledWith(expect.arrayContaining(["-m", "venv", core.managedEnvDir(home)]), expect.anything());
      expect(run).toHaveBeenCalledWith(
        [managed, "-m", "pip", "install", "--disable-pip-version-check", "--upgrade", "openbooks~=0.2.0"],
        expect.anything(),
      );
    } finally {
      discover.mockRestore();
      run.mockRestore();
      if (before === undefined) delete process.env.OPENBOOKS_HOME; else process.env.OPENBOOKS_HOME = before;
      if (pinned !== undefined) process.env.OPENBOOKS_PYTHON = pinned;
    }
  });

  it("keeps install-engine as an alias of setup", async () => {
    const c = capture();
    expect(await main(["install-engine", "--help"], c.io)).toBe(EXIT.ok);
    expect(c.out()).toContain("setup|install-engine");
  });

  it("prints ready-to-paste MCP client settings with an absolute --root", async () => {
    const c = capture();
    expect(await main(["mcp-config", "--root", work, "--json"], c.io)).toBe(EXIT.ok);
    const cfg = JSON.parse(c.out()) as { mcpServers: { openbooks: { command: string; args: string[] } } };
    expect(cfg.mcpServers.openbooks).toEqual({ command: "npx", args: ["-y", "-p", "@lumeo_hq/openbooks", "openbooks-mcp", "--root", resolve(work)] });
    const t = capture();
    expect(await main(["mcp-config"], t.io)).toBe(EXIT.ok);
    expect(t.out()).toContain("claude mcp add openbooks -- npx -y -p @lumeo_hq/openbooks openbooks-mcp");
  });

  it.skipIf(!python)("try releases the built-in sample", async () => {
    const c = capture();
    expect(await main(["try", "--python", python ?? ""], c.io)).toBe(EXIT.ok);
    expect(c.out()).toContain("sample statement: released");
  });

  it("fails with exit 3 and a hint when there is no usable Python, without throwing", async () => {
    const c = capture();
    expect(await main(["install-engine", "--python", join(work, "no-such-python")], c.io)).toBe(EXIT.engine);
    expect(c.err()).toContain("no Python interpreter was found");
    expect(c.err()).toContain("python.org");
  });

  it.skipIf(!python)("does nothing when a working engine is already installed", async () => {
    const c = capture();
    expect(await main(["install-engine", "--python", python ?? ""], c.io)).toBe(EXIT.ok);
    expect(c.out()).toContain("already installed");
  });

  it("--version prints the package version", async () => {
    const c = capture();
    expect(await main(["--version"], c.io)).toBe(EXIT.ok);
    expect(c.out().trim()).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("runs no npm lifecycle script, so installing the package never runs pip", () => {
    const pkg = JSON.parse(readFileSync(join(here, "../package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(pkg.scripts.postinstall).toBeUndefined();
    expect(pkg.scripts.preinstall).toBeUndefined();
    expect(pkg.scripts.install).toBeUndefined();
  });
});

describe("engine version line", () => {
  const versionOf = (dir: string) => (JSON.parse(readFileSync(join(repo, "packages/js", dir, "package.json"), "utf8")) as { version: string }).version;

  it("installs the engine series named in package.json, independent of the CLI version", () => {
    expect(versionOf("cli")).toMatch(/^\d+\.\d+\.\d+$/);
    expect(engineRange()).toBe("~=0.2.0");
    expect(core.engineRequirement(true)).toBe("openbooks[scan]~=0.2.0");
    expect(core.isEngineInSeries("0.2.7")).toBe(true);
    expect(core.isEngineInSeries("0.20.0")).toBe(false);
  });
});
