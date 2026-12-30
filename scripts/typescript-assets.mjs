// Serve the compiler locally. The raw wasm exceeds the Workers Assets file limit.
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import ts from "typescript/package.json" with { type: "json" };
import wasm from "@typescript/typescript-wasip1-wasm/package.json" with { type: "json" };

const { version } = ts;
if (wasm.version !== version)
  throw new Error("TypeScript and Wasm versions must match");
const base = new URL(
  import.meta.resolve("@typescript/typescript-wasip1-wasm/lib/tsc.wasm"),
);
const dir = `public/typescript/${version}`;
mkdirSync(dir, { recursive: true });
writeFileSync(
  dir + "/compiler.bin",
  gzipSync(readFileSync(base), { level: 6 }),
);
for (const name of ["LICENSE", "NOTICE.txt"])
  copyFileSync(new URL("../" + name, base), dir + "/" + name);

// Ship only the standard library closure for our script runtime.
const files = {};
function include(name) {
  if (files[name]) return;
  const source = (files[name] = readFileSync(new URL(name, base), "utf8"));
  for (const [, lib] of source.matchAll(/<reference lib="([^"]+)"/g)) {
    if (!lib.endsWith(".sharedmemory")) include("lib." + lib + ".d.ts");
  }
}
include("lib.es2022.d.ts");
writeFileSync(dir + "/libs.json", JSON.stringify(files));
