import { serverBundleKiB, scriptBundleKiB } from "../shared/limits.ts";
import { readImportMap, roomOrigin } from "./import-map.ts";
import { build, initialize, type Loader } from "esbuild-wasm";
import wasmURL from "esbuild-wasm/esbuild.wasm?url";
import { limited } from "../src/limited.ts";
import type { Sources } from "./project.ts";

let ready: Promise<void> | undefined;

function resolveModule(
  specifier: string,
  importer: string,
  remote: boolean,
  files: Sources,
  mapped?: URL,
) {
  const isLocal = mapped
    ? mapped.origin === roomOrigin
    : !remote && (/^\.{1,2}\//.test(specifier) || specifier.startsWith("/"));
  if (isLocal) {
    const path = mapped ?? new URL(specifier, roomOrigin + "/" + importer);
    if (path.origin !== roomOrigin) throw new Error("Invalid local module");
    const base = decodeURIComponent(path.pathname.slice(1));
    for (const suffix of [
      "",
      ".ts",
      ".js",
      ".tsx",
      ".jsx",
      ".mjs",
      ".json",
      "/index.ts",
      "/index.js",
      "/index.tsx",
      "/index.jsx",
    ]) {
      if (Object.hasOwn(files, base + suffix))
        return { namespace: "room", path: base + suffix };
    }
    if (/\.jsx?$/.test(base)) {
      for (const ext of [".ts", ".tsx"]) {
        const candidate = base.replace(/\.jsx?$/, ext);
        if (Object.hasOwn(files, candidate))
          return { namespace: "room", path: candidate };
      }
    }
    throw new Error("Cannot find module " + specifier);
  }
  const url =
    mapped ??
    new URL(
      specifier.replace(/^npm:/, ""),
      remote ? importer : "https://esm.sh/",
    );
  if (
    url.origin !== "https://esm.sh" ||
    url.protocol !== "https:" ||
    url.username ||
    url.password
  )
    throw new Error("Only imports from https://esm.sh are supported");
  url.hash = "";
  return { namespace: "cdn", path: url.href };
}

// Modules are fetched as data only. The resulting code runs in the guest or
// in the existing opaque iframe, never in the editor's JavaScript context.
export async function bundle(
  entry: string,
  files: Sources,
  mode: "script" | "browser" | "server",
) {
  const map = readImportMap(files);
  await (ready ??= initialize({ wasmURL }).catch((error) => {
    ready = undefined;
    throw error;
  }));
  const signal = AbortSignal.timeout(20000);
  let remaining = 4 * 1024 * 1024,
    count = 0;
  const server = mode === "server";
  let browser = mode === "browser";
  const result = await build({
    stdin: {
      contents: server
        ? 'import * as app from "./' + entry + '"; register(app);'
        : 'import "./' + entry + '";',
      loader: "js",
    },
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
    jsxImportSource: map ? "react" : "https://esm.sh/react@19.3.1",
    minify: true,
    legalComments: "none",
    logLevel: "silent",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [
      {
        name: "room",
        setup(build) {
          build.onResolve({ filter: /.*/ }, (args) => {
            const remote = args.namespace === "cdn";
            // The synthetic wrapper always starts at the room's real entry.
            const mapped =
              remote || args.namespace === "room"
                ? map?.resolve(
                    args.path,
                    remote ? args.importer : "/" + args.importer,
                  )
                : undefined;
            if (
              !mapped &&
              server &&
              args.namespace === "room" &&
              (args.path === "node:http" || args.path === "http")
            )
              return { namespace: "builtin", path: "http" };
            const specifier =
              !remote && args.path === "react/jsx-runtime"
                ? "https://esm.sh/react@19.3.1/jsx-runtime"
                : args.path;
            const resolved = resolveModule(
              specifier,
              args.importer,
              remote,
              files,
              mapped,
            );
            if (
              !server &&
              args.namespace === "room" &&
              resolved.namespace === "cdn" &&
              /^\/react-dom(?:@|\/|$)/.test(new URL(resolved.path).pathname)
            )
              browser = true;
            return resolved;
          });
          build.onLoad({ filter: /.*/, namespace: "builtin" }, () => ({
            contents:
              "export default http; export const createServer = http.createServer;",
          }));
          build.onLoad({ filter: /.*/, namespace: "room" }, ({ path }) => {
            const ext = path.split(".").pop();
            const loader: Loader =
              ext === "ts" || ext === "tsx" || ext === "json"
                ? ext
                : ext === "js" || ext === "jsx" || ext === "mjs"
                  ? "jsx"
                  : "text";
            return { contents: files[path], loader };
          });
          build.onLoad({ filter: /.*/, namespace: "cdn" }, async ({ path }) => {
            if (++count > 64)
              throw new Error("Too many esm.sh modules (maximum 64)");
            const res = await fetch(path, {
              signal,
              credentials: "omit",
              redirect: "error",
              referrerPolicy: "no-referrer",
            }).catch(() => {
              throw new Error(
                "Could not load " +
                  path +
                  ". Check the module URL and your connection.",
              );
            });
            if (!res.ok || !res.body)
              throw new Error(
                "Cannot load " + path + " (HTTP " + res.status + ")",
              );
            const contents = await limited(
              res.body,
              Math.min(remaining, 2 * 1024 * 1024),
            );
            remaining -= contents.length;
            if (remaining < 0)
              throw new Error("esm.sh dependencies exceed 4 MiB");
            return { contents, loader: "js" };
          });
        },
      },
    ],
  });
  const code = result.outputFiles[0].text;
  if (browser) {
    const html = `<!doctype html><meta name="viewport" content="width=device-width">
<style>body{font:16px system-ui;margin:2rem}button{font:inherit;cursor:pointer;padding:.5rem 1rem}</style>
<div id="root"></div>
<script>
function report(error) {
  const output=document.createElement("pre");
  output.textContent=String(error);
  document.body.append(output);
}
addEventListener("error", event=>report(event.message));
addEventListener("unhandledrejection", event=>report(event.reason));
</script>
<script type="module">${code.replace(/<\/script/gi, "<\\/script")}</script>`;
    return { html };
  }
  const adapter = server ? (await import("./guest-http.js?raw")).default : "";
  const program = `await (async()=>{\n${adapter}\n${code}\n})()`;
  const limit = server ? serverBundleKiB : scriptBundleKiB;
  if (new TextEncoder().encode(program).length > limit * 1024)
    throw new Error(
      `The bundled program exceeds the ${limit} KiB sandbox limit. Import a smaller module or a package subpath.`,
    );
  return { code: program };
}
