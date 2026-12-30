# Runison runtimes

All five entry points support stateless script runs. Each exposes the sandbox-workers Interpreter Durable Object for short-lived HTTP servers. Each runtime configuration includes an INTERPRETER binding and a five-minute idle timeout.

The runtime definitions in `workers.ts` disable public URLs. The gateway accesses them through the JAVASCRIPT, PYTHON, RUBY, PERL and PHP Service Bindings in the root `cloudflare.config.ts`.

Run `pnpm install` from the repository root. Use `pnpm dev` to start all seven Workers together. To inspect runtime bundles, use `pnpm sandbox:dry-run`. Deploy the runtimes with `pnpm sandbox:deploy` before deploying the gateway. If you rename a runtime, change its service name in the gateway configuration too.

The workspace pnpm patch for @sandbox-workers/javascript raises the interpreter RPC code limit to 256 KiB for bundled HTTP servers. Script requests retain the 64 KiB protocol limit. When updating the runtime, check for upstream configuration support and run tests/hosting.test.mjs against the updated Worker before deploying.
