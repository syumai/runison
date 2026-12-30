# Runison runtimes

All five entry points support stateless script runs. Each exposes the sandbox-workers Interpreter Durable Object for short-lived HTTP servers. Each Wrangler configuration includes an INTERPRETER binding and a five-minute idle timeout.

The five Wrangler configs disable public URLs. The gateway accesses them through the JAVASCRIPT, PYTHON, RUBY, PERL and PHP Service Bindings in the root wrangler.toml.

Run `pnpm install` from the repository root. Use `pnpm dev` to start all six Workers together. To inspect runtime bundles, use `pnpm sandbox:dry-run`. Deploy the runtimes with `pnpm sandbox:deploy` before deploying the gateway. If you rename a runtime, change its service name in the gateway configuration too.
