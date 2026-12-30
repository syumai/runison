# Suggested commands

Run commands from the repository root with Node.js 24 and pnpm 12.

- `pnpm install --frozen-lockfile` installs workspace dependencies.
- `pnpm dev` starts the Cloudflare Vite plugin at http://localhost:8787.
- `pnpm check` checks the TypeScript configurations.
- `pnpm exec playwright install chromium` installs the browser for the tests.
- `pnpm test` runs the test suite against the local server.
- `pnpm build` generates the production Build Output.
- `pnpm cf:deploy --dry-run` checks the gateway and preview builds.
- `pnpm sandbox:dry-run` checks all five runtime Workers.

See the README for deployment order and namespace requirements.
