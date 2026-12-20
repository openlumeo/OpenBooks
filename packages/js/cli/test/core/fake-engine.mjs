import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, dirname, join } from "node:path";

const args = process.argv.slice(2);
const mode = process.env.FAKE_MODE ?? "ok";
const cmd = args[2];
const info = { name: "openbooks", version: "0.0.0-fake", schema_version: "openbooks.v1", layout_api: mode === "old" ? 0 : 1,
               python: "3.12.0", layouts: [], known_layouts: [], frontends: [], linker: false };

if (cmd === "engine-info") {
  if (mode === "no_module") { console.error("No module named openbooks"); process.exit(1); }
  if (mode === "null_info") { console.log("null"); process.exit(0); }
  console.log(JSON.stringify(info));
  process.exit(0);
}
if (cmd !== "run") process.exit(2);

const out = args[args.indexOf("--out") + 1];
const files = args.slice(args.findIndex((a, i) => i > 3 && !a.startsWith("--") && args[i - 1] !== "--out" && args[i - 1] !== "--currency" && args[i - 1] !== "--opening") );
if (mode === "hang") setInterval(() => {}, 1000);
else if (mode === "crash") { console.error("Traceback (most recent call last):\n  boom"); process.exit(3); }
else if (mode === "garbage") { console.log("this is not json"); process.exit(0); }
else if (mode === "noisy") { process.stdout.write("x".repeat(5_000_000)); setInterval(() => {}, 1000); }
else {
  mkdirSync(out, { recursive: true });
  const noTorch = mode === "no_torch" && args.includes("--model");
  const code = noTorch ? "UNSUPPORTED_INPUT" : "UNKNOWN_LAYOUT";
  for (const f of files) {
    const sha = createHash("sha256").update(readFileSync(f)).digest("hex");
    const name = mode === "wrong_file" ? "0".repeat(64) : sha;
    const doc = mode === "bad_doc" ? { schema_version: "openbooks.v1", status: "refused", data: null }
      : { schema_version: "openbooks.v1", status: "refused", data: null, error: {
          code, message: noTorch ? "Cannot load the model checkpoint (ModuleNotFoundError). Check roles_head.pt and the PyTorch installation." : basename(f), file_sha256: mode === "wrong_hash" ? "0".repeat(64) : sha,
        } };
    const target = join(out, `${name}.json`);
    writeFileSync(target, JSON.stringify(doc));
    const output = mode === "external_path" ? join(out, "alternate", `${name}.json`) : target;
    if (output !== target) {
      mkdirSync(dirname(output), { recursive: true });
      writeFileSync(output, JSON.stringify(doc));
    }
    console.log(JSON.stringify({ file: basename(f), status: "refused", code, output: mode === "bad_line" ? null : output }));
  }
  console.log(JSON.stringify({ engine: info }));
  process.exit(1);
}
