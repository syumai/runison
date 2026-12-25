import { defineConfig } from "vite";

export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vim",
              includeDependenciesRecursively: false,
              test: /node_modules\/@replit\//,
              priority: 2,
            },
            {
              name: "languages",
              test: /node_modules\/@codemirror\/(lang-|legacy-modes)/,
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
