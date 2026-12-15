import { readFile, writeFile } from "node:fs/promises";

// OpenNext copies developer dotenv files here. Workers use runtime bindings only.
const target = new URL("../.open-next/cloudflare/next-env.mjs", import.meta.url);
const source = await readFile(target, "utf8");
const modes = ["production", "development", "test"];
if (!modes.every(mode => source.includes(`export const ${mode} =`))) {
  throw new Error("Unexpected OpenNext environment format. Inspect the build before publishing.");
}
await writeFile(target, modes.map(mode => `export const ${mode} = {};\n`).join(""));
