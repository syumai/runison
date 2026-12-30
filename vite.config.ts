import { cloudflare } from "@cloudflare/vite-plugin";
import { bindings } from "cf/config";
import { runtimes, sandbox, preview } from "./workers.ts";
import { defineConfig } from "vite";

export default defineConfig(({ command }) => ({
  plugins: [
    cloudflare({
      types: { generate: false },
      config: (config) =>
        command === "serve"
          ? {
              ...config,
              worker: {
                ...config.worker,
                env: {
                  ...config.worker.env,
                  ENVIRONMENT: bindings.text("development"),
                },
              },
            }
          : config,
      auxiliaryWorkers: [
        ...runtimes.map((language) => ({ config: sandbox(language) })),
        { config: preview },
      ],
    }),
  ],
  server: { cors: false, port: 8787, strictPort: true },
  preview: { port: 8787, strictPort: true },
  worker: { format: "es" },
  environments: {
    ...Object.fromEntries(
      runtimes.map((language) => [
        "runison_sandbox_" + language,
        { optimizeDeps: { exclude: ["@sandbox-workers/" + language] } },
      ]),
    ),
    client: {
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [
                {
                  name: "vim",
                  includeDependenciesRecursively: false,
                  test: /node_modules\/@replit\/codemirror-vim\//,
                  priority: 2,
                },
                {
                  name: "languages",
                  includeDependenciesRecursively: false,
                  test: /node_modules\/(?:@codemirror\/(?:lang-|legacy-modes)|@lezer\/(?:javascript|python))/,
                  priority: 2,
                },
                {
                  name: "editor",
                  test: /node_modules\/(?:@codemirror|@lezer)\//,
                },
                {
                  name: "collaboration",
                  test: /node_modules\/(?:yjs|lib0|y-websocket|y-protocols)\//,
                },
              ],
            },
          },
        },
      },
    },
  },
}));
