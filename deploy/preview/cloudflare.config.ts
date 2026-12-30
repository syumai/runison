import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "runison-preview",
    compatibilityDate: "2026-12-17",
    entrypoint: "../../src/preview.ts",
    workersDev: true,
    previewUrls: false,
    env: {
      SERVERS: bindings.durableObject({
        worker: "jssync",
        exportName: "HttpSession",
      }),
    },
  },
});
