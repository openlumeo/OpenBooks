import { fileURLToPath } from "node:url";

// Sets up the Python engine after `npm install -g @lumeo_hq/openbooks`, in its own environment in ~/.openbooks.
// It installs only the small base engine. OCR and PyTorch are gigabytes, so they wait for `openbooks setup --scan`.
// Skipped under npx (an MCP client starting the server must not wait on pip), in CI, and with OPENBOOKS_SKIP_PYTHON.
const hint = "openbooks: to finish setup, run: npx -y @lumeo_hq/openbooks setup";
try {
  const here = fileURLToPath(import.meta.url);
  if (!here.split(/[\\/]/).includes("node_modules")) process.exit(0);
  if (process.env.OPENBOOKS_SKIP_PYTHON || process.env.CI) process.exit(0);
  if (process.env.npm_command === "exec") process.exit(0);

  const { installEngine } = await import("../dist/install-engine.js");
  const r = await installEngine({ timeoutMs: 5 * 60_000, log: (l) => console.log(`openbooks: ${l}`) });
  console.log(`openbooks: ${r.detail}`);
  if (r.status === "failed") {
    console.log("openbooks: the JavaScript packages are installed, but the Python engine is not.");
    if (r.hint) console.log(`openbooks: ${r.hint}`);
    console.log(hint);
  } else {
    console.log("openbooks: ready. Check it with: openbooks try   (scans and photos: openbooks setup --scan)");
  }
} catch (e) {
  console.log(`openbooks: skipped the Python engine step (${e instanceof Error ? e.message : e}).`);
  console.log(hint);
}
process.exit(0);
