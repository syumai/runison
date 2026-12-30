import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig({
  worker: {
    name: "jssync",
    compatibilityDate: "2026-12-17",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "../src/worker.ts",
    workersDev: false,
    previewUrls: false,
    domains: [
      "jssync.syumai.dev",
      "runison.syumai.app",
      "runison-preview.syumai.app",
    ],
    env: {
      ENVIRONMENT: bindings.text("production"),
      JAVASCRIPT: bindings.worker({
        worker: "runison-sandbox-javascript",
      }),
      PYTHON: bindings.worker({
        worker: "runison-sandbox-python",
      }),
      RUBY: bindings.worker({
        worker: "runison-sandbox-ruby",
      }),
      PERL: bindings.worker({
        worker: "runison-sandbox-perl",
      }),
      PHP: bindings.worker({
        worker: "runison-sandbox-php",
      }),
      SERVERS: bindings.durableObject({
        worker: "jssync",
        exportName: "HttpSession",
      }),
      ROOMS: bindings.durableObject({
        worker: "jssync",
        exportName: "RunisonRoom",
      }),
      ROOM_IDS: bindings.durableObject({
        worker: "jssync",
        exportName: "JSSyncDurableObject",
      }),
      ASSETS: bindings.assets(),
    },
    exports: {
      HttpSession: exports.durableObject({ storage: "sqlite" }),
      RunisonRoom: exports.durableObject({ storage: "sqlite" }),
      JSSyncDurableObject: exports.durableObject({
        storage: "legacy-kv",
      }),
    },
  },
});
