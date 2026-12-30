import { bindings, exports } from "cf/config";
// Existing Cloudflare identity. Changing this without transferring the
// namespaces would send returning users to empty rooms.
export const gatewayName = "runison";
export const runtimes = [
  "javascript",
  "python",
  "ruby",
  "perl",
  "php",
] as const;
export function sandbox(language: (typeof runtimes)[number]) {
  const name = "runison-sandbox-" + language;
  return {
    name,
    compatibilityDate: "2026-12-17",
    entrypoint: "./sandbox/" + language + ".js",
    workersDev: false,
    previewUrls: false,
    limits: { cpuMs: 2000 },
    env: {
      INTERPRETER_IDLE_TTL_MS: bindings.text("300000"),
      INTERPRETER: bindings.durableObject({
        worker: name,
        exportName: "Interpreter",
      }),
    },
    exports: { Interpreter: exports.durableObject({ storage: "sqlite" }) },
  };
}
export const preview = {
  name: "runison-preview",
  compatibilityDate: "2026-12-17",
  entrypoint: "./src/preview.ts",
  workersDev: true,
  previewUrls: false,
  env: {
    SERVERS: bindings.durableObject({
      worker: gatewayName,
      exportName: "HttpSession",
    }),
  },
};
