import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { EngineError } from "./errors.js";

export const PLATFORM_PACKAGES: Readonly<Record<string, string>> = {
  "win32-x64": "@lumeo_hq/openbooks-win32-x64",
  "darwin-arm64": "@lumeo_hq/openbooks-darwin-arm64",
  "darwin-x64": "@lumeo_hq/openbooks-darwin-x64",
  "linux-x64": "@lumeo_hq/openbooks-linux-x64",
  "linux-arm64": "@lumeo_hq/openbooks-linux-arm64",
};

export const NATIVE_BINARY_ENV = "OPENBOOKS_NATIVE";
const NATIVE_BINARY_NAME = "openbooks-verify";

export interface NativeLookup {
  platform?: string;
  arch?: string;
  env?: NodeJS.ProcessEnv;
  anchor?: string;
}

export function nativeBinary(lookup: NativeLookup = {}): string | undefined {
  const env = lookup.env ?? process.env;
  const override = env[NATIVE_BINARY_ENV];
  if (override !== undefined && override.trim() !== "") {
    if (!existsSync(override)) {
      throw new EngineError("engine_not_installed", `${NATIVE_BINARY_ENV} points to ${override}, which does not exist`,
        `fix the path, or unset ${NATIVE_BINARY_ENV} to use the native engine from the installed platform package`);
    }
    return override;
  }
  const platform = lookup.platform ?? process.platform;
  const arch = lookup.arch ?? process.arch;
  const pkg = PLATFORM_PACKAGES[`${platform}-${arch}`];
  if (pkg === undefined) return undefined;
  let manifest: string;
  try {
    manifest = createRequire(lookup.anchor ?? import.meta.url).resolve(`${pkg}/package.json`);
  } catch {
    return undefined;
  }
  const exe = platform === "win32" ? `${NATIVE_BINARY_NAME}.exe` : NATIVE_BINARY_NAME;
  const bin = join(dirname(manifest), "bin", exe);
  return existsSync(bin) ? bin : undefined;
}
