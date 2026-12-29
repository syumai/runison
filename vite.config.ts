import { defineConfig } from "vite";

export default defineConfig({
  worker: { format: "es" },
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
});
