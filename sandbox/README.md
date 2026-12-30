# Runison runtimes

All five entry points support stateless script runs. Each exposes the sandbox-workers Interpreter Durable Object for short-lived HTTP servers. Each Wrangler configuration includes an INTERPRETER binding and a five-minute idle timeout.

Ruby and PHP use [sandbox-workers 3ff058d](https://github.com/syumai/sandbox-workers/commit/3ff058dee9ebc065769dcfe40cf67f4ba953c8ca) because npm 0.2.2 lacks their Interpreter exports. Development and runtime deployment run `scripts/stateful-runtimes.sh` to build these two Workers from the pinned revision on first use. This requires Git, a POSIX shell and network access. The build is cached in `sandbox/.runtime`.

The five Wrangler configs disable public URLs. The gateway accesses them through the JAVASCRIPT, PYTHON, RUBY, PERL and PHP Service Bindings in the root wrangler.toml.

Run `pnpm install` from the repository root. Use `pnpm dev` to start all six Workers together. To inspect runtime bundles, use `pnpm sandbox:dry-run`. Deploy the runtimes with `pnpm sandbox:deploy` before deploying the gateway. If you rename a runtime, change its service name in the gateway configuration too.
