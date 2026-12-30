import { build, initialize } from "esbuild-wasm";
import wasmURL from "esbuild-wasm/esbuild.wasm?url";
import { bundleModules } from "./bundle-modules.ts";
import type { Sources } from "./project.ts";

let ready: Promise<void> | undefined;
export async function bundle(
  entry: string,
  files: Sources,
  mode: "script" | "browser" | "server",
) {
  await (ready ??= initialize({ wasmURL }).catch((error) => {
    ready = undefined;
    throw error;
  }));
  const adapter =
    mode === "server"
      ? (await import("../shared/guest-http.txt?raw")).default
      : "";
  return bundleModules(build, adapter, entry, files, mode);
}
