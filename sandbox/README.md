# Runison runtimes

Each entry point exports one stateless sandbox-workers runtime. The four Wrangler configs disable public URLs. The gateway accesses them through the JAVASCRIPT, PYTHON, RUBY and PERL Service Bindings in the root wrangler.toml.

Run `pnpm install` from the repository root. Use `pnpm dev` to start all five Workers together. To inspect runtime bundles, use `pnpm sandbox:dry-run`. Deploy the runtimes with `pnpm sandbox:deploy` before deploying the gateway. If you rename a runtime, change its service name in the gateway configuration too.
