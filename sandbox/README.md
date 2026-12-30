# Runison runtimes

All five entry points support stateless script runs. The JavaScript Worker also exposes the sandbox-workers Interpreter Durable Object for short-lived JS and TS HTTP servers. Its INTERPRETER binding and five-minute idle timeout are configured in wrangler.javascript.jsonc. The five Wrangler configs disable public URLs. The gateway accesses them through the JAVASCRIPT, PYTHON, RUBY, PERL and PHP Service Bindings in the root wrangler.toml.

Run `pnpm install` from the repository root. Use `pnpm dev` to start all six Workers together. To inspect runtime bundles, use `pnpm sandbox:dry-run`. Deploy the runtimes with `pnpm sandbox:deploy` before deploying the gateway. If you rename a runtime, change its service name in the gateway configuration too.
